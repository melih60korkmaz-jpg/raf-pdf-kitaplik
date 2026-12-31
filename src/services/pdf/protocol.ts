import type { ReadingColors } from './readingTheme.ts';
import type { TextLine } from './textLines.ts';

/** React Native ile WebView içindeki PDF motoru arasındaki mesajlar. */
export interface Rect {
  /** Sayfa boyutuna göre 0–1 */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface EngineHighlight {
  id: string;
  page: number;
  color: string;
  text: string;
  /** Metin görünümünde yapılan vurguda boştur; yer metinden bulunur. */
  rects: Rect[];
}

export interface EngineTheme extends ReadingColors {
  /** PDF'in kendi renkleri olduğu gibi gösterilir. */
  original: boolean;
}

export type TextFont = 'georgia' | 'serif' | 'sans' | 'lora' | 'literata';

/** Metin görünümünün (yeniden akış) dizgisi. */
export interface TextLayout {
  font: TextFont;
  align: 'left' | 'justify';
  /** em */
  letterSpacing: number;
  /** Verilirse satır bu kadar em'i aşmaz; geniş ekranda göz satırı kaybetmesin. */
  measure?: number;
  /** piksel */
  size: number;
  lineHeight: number;
  /** em */
  paragraphGap: number;
  /** piksel */
  margin: number;
  /** Kullanılabilir genişliğin yüzdesi. */
  width: number;
}

export interface ReaderOptions {
  page: number;
  zoom: number;
  mode: 'scroll' | 'paged';
  direction: 'ltr' | 'rtl';
  transition: 'curl' | 'slide' | 'none';
  fit: 'width' | 'page';
  spread: boolean;
  /** Yatay okuma: sayfanın kenar boşlukları kırpılır, yazı sütunu ekranı doldurur; dikey kaydırmada geçerlidir. */
  crop: boolean;
  theme: EngineTheme;
  /** reflow: PDF'in metni ekrana göre yeniden dizilir. */
  layout: 'original' | 'reflow';
  text: TextLayout;
  brightness: number;
  /** Doğal kâğıt görünümü. */
  paper: boolean;
}

/** Metin görünümünde ayraçla başlayan bölüm. */
export interface EngineChapter {
  page: number;
  title: string;
}

export interface SearchMatch {
  page: number;
  before: string;
  match: string;
  after: string;
}

export interface OutlineItem {
  title: string;
  page: number;
  depth: number;
}

/** Üretilecek PDF'in bir sayfası: hangi kaynağın kaçıncı sayfası ve eklenecek dönüş. */
export interface OutputPage {
  source: number;
  page: number;
  rotate: 0 | 90 | 180 | 270;
}

export type ToolMessage =
  | { type: 'tool-opened'; source: number; pageCount: number }
  | { type: 'tool-thumb'; source: number; page: number; image: string; ratio: number }
  /** Kaynaklardan şimdiye kadar okunan bayt. */
  | { type: 'tool-progress'; loaded: number }
  | { type: 'tool-output'; size: number }
  | { type: 'tool-chunk'; begin: number; end: number; data: string }
  /** `source`: açılamayan kaynak; -1 çıktı üretilemedi. */
  | { type: 'tool-error'; source: number; message: 'password' | 'open' | 'build' };

export type EngineMessage =
  | { type: 'ready' }
  | { type: 'range'; begin: number; end: number; source: number }
  | { type: 'cover'; pageCount: number; image: string; author: string }
  | { type: 'password'; wrong: boolean }
  | { type: 'outline'; items: OutlineItem[] }
  | { type: 'opened'; pageCount: number; hasText: boolean }
  | { type: 'rendered'; page: number; hasText: boolean }
  | { type: 'position'; page: number; zoom: number }
  | { type: 'tap' }
  | { type: 'turn' }
  | { type: 'selection'; page: number; text: string; rects: Rect[] }
  | { type: 'selection-clear' }
  | { type: 'highlight-tap'; id: string }
  | { type: 'search'; query: string; matches: SearchMatch[]; done: boolean }
  | { type: 'page-text'; page: number; pages: { page: number; lines: TextLine[] }[] }
  | ToolMessage
  | { type: 'error'; message: string };
