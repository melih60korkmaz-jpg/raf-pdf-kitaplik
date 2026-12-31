import { trLower } from '../../utils/turkish.ts';
import type { Sentence } from './textCleaning.ts';

/** Cümle cümle okur. Duraklatma, Android'de de çalışsın diye durdurup aynı cümleden sürdürmektir. */
export interface Speaker {
  speak(text: string, callbacks: SpeakCallbacks): void;
  stop(): void;
  /** Sıradaki cümleler; ağdan ses alan okuyucu bunları önceden hazırlar. */
  prepare?(texts: string[]): void;
}

export interface SpeakCallbacks {
  onDone(): void;
  onError(message?: string): void;
  onBuffering?(waiting: boolean): void;
}

/** Türkçe anlatımda 1× hızda saniyedeki yaklaşık harf sayısı; süre tahminleri buna dayanır. */
export const CHARS_PER_SECOND = 15;
const AHEAD = 3;

export interface SpeechState {
  status: 'idle' | 'loading' | 'playing' | 'paused';
  page: number;
  index: number;
  total: number;
  notice: string | null;
  /** Sıradaki cümlenin sesi bekleniyor. */
  buffering: boolean;
  /** Bu sayfada kalan ve okunan sayfaların ortalama harf sayısı. */
  charsLeft: number;
  charsPerPage: number;
}

export const IDLE: SpeechState = { status: 'idle', page: 1, index: 0, total: 0, notice: null, buffering: false, charsLeft: 0, charsPerPage: 0 };

const letters = (text: string) => trLower(text).replace(/[^\p{L}\d]+/gu, '');

/** Seçilen metnin içinde bulunduğu cümle; bulunamazsa sayfa başı. */
export function sentenceAt(sentences: Sentence[], text: string): number {
  const wanted = letters(text).slice(0, 40);
  const marks = sentences.map((s) => letters(s.mark));
  let at = wanted ? marks.join('').indexOf(wanted) : -1;
  if (at < 0) return 0;
  return Math.max(0, marks.findIndex((mark) => (at -= mark.length) < 0));
}

export class SpeechController {
  private sentences: Sentence[] = [];
  private generation = 0;
  private emptyPages = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private from = '';
  private next: { page: number; sentences: Sentence[] } | null = null;
  private asked = 0;
  private readonly sizes = new Map<number, number>();
  state: SpeechState = IDLE;

  constructor(
    private readonly speaker: Speaker,
    private readonly requestPage: (page: number) => void,
    private readonly pageCount: () => number,
    private readonly onChange: (state: SpeechState, sentence: string | null) => void,
  ) {}

  private set(changes: Partial<SpeechState>) {
    this.state = { ...this.state, ...changes };
    this.state.charsLeft = this.sentences.slice(this.state.index).reduce((sum, s) => sum + s.say.length, 0);
    const speaking = this.state.status === 'playing' || this.state.status === 'paused';
    this.onChange(this.state, speaking ? (this.sentences[this.state.index]?.mark ?? null) : null);
  }

  /** `from`: sayfada okumanın başlayacağı metin. */
  start(page: number, from = '') {
    this.halt();
    this.from = from;
    this.next = null;
    this.asked = 0;
    this.emptyPages = 0;
    this.sentences = [];
    this.set({ status: 'loading', page, index: 0, total: 0, notice: null });
    this.requestPage(page);
  }

  /** İstenen sayfanın cümleleri geldi. */
  provide(page: number, sentences: Sentence[]) {
    if (page === this.asked && page === this.state.page + 1 && this.state.status !== 'loading') {
      this.next = { page, sentences };
      this.prepare();
      return;
    }
    if (this.state.status !== 'loading' || page !== this.state.page) return;
    if (sentences.length === 0) {
      // Metinsiz (taranmış) sayfaları atlar; üç tane üst üste gelirse durur.
      if (++this.emptyPages >= 3 || page >= this.pageCount()) {
        this.set({ status: 'idle', notice: 'Bu sayfalarda okunabilir metin yok. Taranmış sayfalar için OCR henüz desteklenmiyor.' });
        return;
      }
      this.set({ page: page + 1 });
      this.requestPage(page + 1);
      return;
    }
    this.emptyPages = 0;
    this.sentences = sentences;
    this.sizes.set(page, sentences.reduce((sum, s) => sum + s.say.length, 0));
    const charsPerPage = [...this.sizes.values()].reduce((a, b) => a + b, 0) / this.sizes.size;
    const index = this.from ? sentenceAt(sentences, this.from) : 0;
    this.from = '';
    this.set({ status: 'playing', index, total: sentences.length, charsPerPage });
    this.speakCurrent();
  }

  private open(page: number) {
    const ready = this.next?.page === page ? this.next.sentences : null;
    this.next = null;
    this.set({ status: 'loading', page, index: 0, total: 0 });
    if (ready) this.provide(page, ready);
    else this.requestPage(page);
  }

  private prepare() {
    if (!this.speaker.prepare || this.state.status !== 'playing') return;
    const { index, page } = this.state;
    const coming = this.sentences.slice(index + 1, index + 1 + AHEAD);
    if (coming.length < AHEAD) {
      if (this.next) coming.push(...this.next.sentences.slice(0, AHEAD - coming.length));
      else if (this.asked !== page + 1 && page < this.pageCount()) {
        this.asked = page + 1;
        this.requestPage(page + 1);
      }
    }
    this.speaker.prepare(coming.map((s) => s.say));
  }

  private speakCurrent() {
    const generation = ++this.generation;
    const { say, pause } = this.sentences[this.state.index];
    this.speaker.speak(say, {
      onDone: () => {
        if (generation !== this.generation) return;
        // Cümle ve paragraf arasında nefes payı.
        if (pause > 0) this.timer = setTimeout(() => this.advance(1), pause);
        else this.advance(1);
      },
      onError: (message) => {
        if (generation !== this.generation) return;
        this.set({ status: 'paused', buffering: false, notice: message ?? 'Ses çalınamadı. Cihazda Türkçe ses yüklü olduğundan emin ol.' });
      },
      onBuffering: (waiting) => {
        if (generation === this.generation && waiting !== this.state.buffering) this.set({ buffering: waiting });
      },
    });
    this.prepare();
  }

  private halt() {
    this.generation++;
    clearTimeout(this.timer);
    this.speaker.stop();
    this.state = { ...this.state, buffering: false };
  }

  private advance(delta: number) {
    const index = this.state.index + delta;
    if (index >= this.sentences.length) {
      if (this.state.page >= this.pageCount()) return this.stop();
      this.open(this.state.page + 1);
      return;
    }
    this.set({ index: Math.max(0, index) });
    if (this.state.status === 'playing') this.speakCurrent();
  }

  private jump(delta: number) {
    if (this.state.status !== 'playing' && this.state.status !== 'paused') return;
    this.halt();
    this.advance(delta);
  }

  /** Paragrafın başı; zaten baştaysa önceki veya sonraki paragraf. */
  skip(delta: 1 | -1) {
    const { index } = this.state;
    const starts = this.sentences.map((s, i) => (i === 0 || s.paragraph !== this.sentences[i - 1].paragraph ? i : -1)).filter((i) => i >= 0);
    const target = delta > 0 ? (starts.find((i) => i > index) ?? this.sentences.length) : (starts.filter((i) => i < index).pop() ?? 0);
    this.jump(target - index);
  }

  /** Yaklaşık `seconds` kadar ileri veya geri; cümle başına yerleşir. */
  seek(seconds: number) {
    const step = seconds > 0 ? 1 : -1;
    let index = this.state.index;
    let left = Math.abs(seconds) * CHARS_PER_SECOND;
    while (left > 0 && index + step >= 0 && index < this.sentences.length) {
      left -= this.sentences[step > 0 ? index : index - 1].say.length;
      index += step;
    }
    this.jump(index - this.state.index);
  }

  pause() {
    if (this.state.status !== 'playing') return;
    this.halt();
    this.set({ status: 'paused' });
  }

  resume() {
    if (this.state.status !== 'paused') return;
    this.set({ status: 'playing', notice: null });
    this.speakCurrent();
  }

  /** Hız veya ses değişince süren cümle yeni ayarla baştan okunur. */
  restartSentence() {
    if (this.state.status !== 'playing') return;
    this.halt();
    this.speakCurrent();
  }

  stop() {
    this.halt();
    this.sentences = [];
    this.next = null;
    this.set({ status: 'idle', index: 0, total: 0, notice: null });
  }
}
