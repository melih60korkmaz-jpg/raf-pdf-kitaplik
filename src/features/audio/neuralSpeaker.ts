import type { Speaker, SpeakCallbacks } from './speechController.ts';

/** Ses dosyasını çalan taraf (expo-audio). */
export interface ClipPlayer {
  play(uri: string, onEnd: () => void): void;
  stop(): void;
}

/** Cümleleri sunucudan alır, sıradakileri önceden hazırlar. */
export class NeuralSpeaker implements Speaker {
  private turn = 0;
  private current = '';
  private readonly pending = new Map<string, { promise: Promise<string>; abort: AbortController }>();

  constructor(
    private readonly load: (text: string, signal: AbortSignal) => Promise<string>,
    private readonly player: ClipPlayer,
  ) {}

  private fetch(text: string): Promise<string> {
    const known = this.pending.get(text);
    if (known) return known.promise;
    const abort = new AbortController();
    const promise = this.load(text, abort.signal);
    this.pending.set(text, { promise, abort });
    const forget = () => {
      if (this.pending.get(text)?.promise === promise) this.pending.delete(text);
    };
    promise.then(forget, forget);
    return promise;
  }

  speak(text: string, { onDone, onError, onBuffering }: SpeakCallbacks) {
    const turn = ++this.turn;
    this.current = text;
    onBuffering?.(true);
    this.fetch(text).then(
      (uri) => {
        if (turn !== this.turn) return;
        onBuffering?.(false);
        this.player.play(uri, () => turn === this.turn && onDone());
      },
      (error: unknown) => {
        if (turn !== this.turn) return;
        onBuffering?.(false);
        onError(error instanceof Error ? error.message : undefined);
      },
    );
  }

  /** Sırada olmayan istekler iptal edilir; sunucu boşuna çalışmaz. */
  prepare(texts: string[]) {
    for (const [text, { abort }] of this.pending) {
      if (text === this.current || texts.includes(text)) continue;
      this.pending.delete(text);
      abort.abort();
    }
    // Hata burada gösterilmez; cümlenin sırası gelince yeniden denenir.
    texts.forEach((text) => void this.fetch(text).catch(() => {}));
  }

  stop() {
    this.turn++;
    this.player.stop();
  }

  /** Okuma bitti: bekleyen istekler de bırakılır. */
  release() {
    this.stop();
    this.current = '';
    this.prepare([]);
  }
}
