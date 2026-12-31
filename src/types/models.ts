import type { TextFont } from '../services/pdf/protocol.ts';
import type { Timer } from '../features/timer/timer.ts';

export type ReadingStatus = 'unread' | 'reading' | 'completed' | 'later';

export interface Book {
  id: string;
  title: string;
  author: string;
  /** Uygulama belge klasörüne göreli yol. iOS'ta mutlak yol güncellemelerde değişebildiği için saklanmaz. */
  filePath: string;
  fileSize: number;
  contentHash: string;
  /** PDF motoru (Aşama 2) okuyana kadar bilinmez. */
  pageCount: number | null;
  coverUri: string | null;
  addedAt: number;
  lastOpenedAt: number | null;
  lastReadPage: number;
  /** 0–1 */
  progress: number;
  readingStatus: ReadingStatus;
  completedAt: number | null;
  collectionId: string | null;
  isFavorite: boolean;
  /** Okuyucuda son kullanılan yakınlaştırma; 1 = sığdırılmış. */
  zoom: number;
  /** Bu kitaba özel okuma teması; null ise genel tema. */
  readingTheme: string | null;
  /** PDF'in içindekiler listesi bölümlere aktarıldı mı. */
  chaptersImported: boolean;
}

/** Kitap bölümü; bitiş sayfası sıradaki bölümden hesaplanır. */
export interface Chapter {
  id: string;
  bookId: string;
  title: string;
  startPage: number;
  /** 0: ana bölüm, 1–2: alt bölüm. */
  depth: number;
  sortOrder: number;
  createdAt: number;
}

export interface Bookmark {
  id: string;
  bookId: string;
  pageNumber: number;
  title: string;
  createdAt: number;
}

export interface Note {
  id: string;
  bookId: string;
  pageNumber: number;
  title: string;
  content: string;
  color: HighlightColor | null;
  selectedText: string | null;
  createdAt: number;
  updatedAt: number;
}

export type HighlightColor = 'yellow' | 'green' | 'blue' | 'pink';

export interface Highlight {
  id: string;
  bookId: string;
  pageNumber: number;
  selectedText: string;
  color: HighlightColor;
  /** Sayfaya göre normalize edilmiş dikdörtgenler (JSON). */
  position: string;
  createdAt: number;
}

export interface Summary {
  id: string;
  bookId: string;
  title: string;
  content: string;
  createdAt: number;
  updatedAt: number;
}

/** Bölüm saklanmaz, sayfadan hesaplanır; bölümler sonradan değişse de doğru kalır. */
export interface Quote {
  id: string;
  bookId: string;
  pageNumber: number;
  text: string;
  comment: string;
  color: HighlightColor | null;
  isFavorite: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface Word {
  id: string;
  bookId: string;
  pageNumber: number;
  word: string;
  meaning: string;
  example: string;
  comment: string;
  category: string;
  isFavorite: boolean;
  createdAt: number;
  updatedAt: number;
}

/** Kitap başına bir tane; bitirme tarihi kitabın kendi kaydındadır. */
export interface BookReview {
  id: string;
  bookId: string;
  /** 0: henüz puan verilmedi, 1–5. */
  rating: number;
  comment: string;
  strengths: string;
  weaknesses: string;
  favoriteChapter: string;
  reread: 'yes' | 'maybe' | 'no' | null;
  createdAt: number;
  updatedAt: number;
}

export type ActivityType =
  | 'added' | 'started' | 'completed' | 'chapter' | 'chapters' | 'note' | 'quote' | 'bookmark' | 'highlight' | 'word' | 'summary' | 'review';

/** Okuma geçmişi satırı; kayıtlardan türetilir (`reading_activities` görünümü). */
export interface Activity {
  id: string;
  bookId: string;
  type: ActivityType;
  pageNumber: number | null;
  description: string;
  createdAt: number;
}

export interface ReadingSession {
  id: string;
  bookId: string;
  startedAt: number;
  endedAt: number;
  /** saniye */
  duration: number;
  pagesRead: number;
  /** Eski sürümde ölçülen oturumlarda bilinmez. */
  startPage: number | null;
  endPage: number | null;
}

/** Raf klasörü; `parentId` doluysa başka bir klasörün içindedir. */
export interface Collection {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: number;
}

export type ThemeMode = 'system' | 'light' | 'dark';

export interface Settings {
  themeMode: ThemeMode;
  userName: string;
  dailyGoalMinutes: number;
  /** shelf: rafta ön kapaklar, spines: rafta sırtlar. */
  libraryView: 'shelf' | 'spines' | 'grid' | 'list';
  /** Genel okuma teması (hazır veya özel tema kimliği). */
  readingTheme: string;
  /** reflow: PDF'in metni ekrana göre yeniden dizilir. */
  pageLayout: 'original' | 'reflow';
  textFont: TextFont;
  textAlign: 'left' | 'justify';
  /** em */
  letterSpacing: number;
  textSize: number;
  lineHeight: number;
  paragraphGap: number;
  textMargin: number;
  textWidth: number;
  pageMode: 'scroll' | 'paged';
  pageDirection: 'ltr' | 'rtl';
  pageTransition: 'curl' | 'slide' | 'none';
  pageFit: 'width' | 'page';
  twoPages: boolean;
  paperEffect: boolean;
  /** Telefon yatırılınca ekran döner ve yatay okuma açılır; kapalıyken uygulama telefonda dikey kalır. */
  landscape: boolean;
  /** Telefon yatayken: sayfanın kendisi ekrana sığdırılmış, yeniden dizilmiş metin veya iki sayfa. */
  landscapeView: 'page' | 'text' | 'double';
  /** Tablette yatay tutunca iki sayfa yan yana. */
  landscapeSpread: boolean;
  pageSound: boolean;
  pageHaptic: boolean;
  soundInSilent: boolean;
  /** 0.5–1 arası görüntü parlaklığı. */
  brightness: number;
  keepAwake: boolean;
  speechRate: number;
  /** Telefonun sesi. */
  speechVoice: string;
  /** device: telefonun kendi sesi, neural: ses sunucusundaki yapay zekâ sesi. */
  speechEngine: 'device' | 'neural';
  neuralVoice: string;
  voiceServer: string;
  voiceCode: string;
  onboardingDone: boolean;
  /** Mağazadan son okunan Pro sahipliği. */
  proUnlocked: boolean;
  /** Pro ürünü mağazada en az bir kez görüldü; o zamana kadar hiçbir özellik kilitlenmez. */
  proOnSale: boolean;
  /** Yarım kalan okuma zamanlayıcısı. */
  readingTimer: Timer | null;
  /** Belge klasörüne göreli yol. */
  profilePhoto: string;
}
