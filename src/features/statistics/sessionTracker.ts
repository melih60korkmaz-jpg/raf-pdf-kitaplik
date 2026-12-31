import type { ReadingSession } from '../../types/models.ts';

/**
 * Okuma süresi yalnızca etkileşimler arasında birikir: kitabın açık kalması tek başına sayılmaz.
 * İki etkileşim arası `MAX_GAP`'ten uzunsa kullanıcı okumuyordu kabul edilir.
 */
export const MAX_GAP = 5 * 60_000;
/** Son etkileşimden sonra eklenebilecek en fazla süre. */
export const TAIL = 60_000;
/** Bir sayfanın "okundu" sayılması için üzerinde kalınması gereken süre. */
export const PAGE_DWELL = 4_000;
/** Bundan kısa oturumlar kaydedilmez. */
export const MIN_SESSION = 10_000;

export class SessionTracker {
  private startedAt: number;
  private last: number;
  private total = 0;
  /** Görünen sayfalar; çift sayfada iki tane. */
  private pages: number[];
  private readonly startPage: number;
  private pageSince: number;
  private readonly read = new Set<number>();

  constructor(pages: number[], now: number) {
    this.startedAt = this.last = this.pageSince = now;
    this.pages = pages;
    this.startPage = pages[0];
  }

  /** Dokunma, sayfa çevirme, kaydırma veya sesli okumada yeni cümle. */
  activity(now: number, pages = this.pages): void {
    const gap = now - this.last;
    if (gap > 0 && gap <= MAX_GAP) this.total += gap;
    if (pages.join() !== this.pages.join()) {
      this.countPages(now);
      this.pages = pages;
      this.pageSince = now;
    } else if (gap > MAX_GAP) this.pageSince = now;
    this.last = now;
  }

  private countPages(now: number) {
    if (now - this.pageSince >= PAGE_DWELL && now - this.last <= MAX_GAP) this.pages.forEach((page) => this.read.add(page));
  }

  /** Oturumu bitirir; kaydetmeye değmeyecek kadar kısaysa null. */
  finish(now: number): Omit<ReadingSession, 'id' | 'bookId'> | null {
    const tail = now - this.last;
    const end = this.last + Math.min(Math.max(tail, 0), TAIL);
    this.countPages(end);
    const duration = this.total + (end - this.last);
    if (duration < MIN_SESSION) return null;
    return {
      startedAt: this.startedAt,
      endedAt: end,
      duration: Math.round(duration / 1000),
      pagesRead: this.read.size,
      startPage: this.startPage,
      endPage: this.pages[this.pages.length - 1],
    };
  }
}
