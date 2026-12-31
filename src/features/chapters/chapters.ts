import type { Chapter } from '../../types/models.ts';

export interface ChapterProgress extends Chapter {
  endPage: number;
  pageTotal: number;
  /** Bölümde gerçekten okunmuş sayfa sayısı. */
  pagesRead: number;
  /** 0–1 */
  progress: number;
}

/**
 * Bitiş sayfası saklanmaz, sıradaki bölümden hesaplanır: bölüm, kendisiyle aynı ya da daha üst düzeydeki
 * ilk bölümden önce biter. Böylece bölüm eklenip silinince aralıklar hep tutarlı kalır.
 * `chapters` başlangıç sayfasına göre sıralı olmalıdır.
 */
export function chapterProgress(chapters: Chapter[], pageCount: number, readPages: ReadonlySet<number>): ChapterProgress[] {
  return chapters
    .filter((chapter) => pageCount === 0 || chapter.startPage <= pageCount)
    .map((chapter, i, list) => {
      const next = list.slice(i + 1).find((other) => other.depth <= chapter.depth);
      // Aynı sayfada başlayan iki bölümde ilki yine o sayfayı kapsar.
      const endPage = Math.max(chapter.startPage, next ? next.startPage - 1 : pageCount);
      const pageTotal = endPage - chapter.startPage + 1;
      let pagesRead = 0;
      for (let page = chapter.startPage; page <= endPage; page++) if (readPages.has(page)) pagesRead++;
      return { ...chapter, endPage, pageTotal, pagesRead, progress: pagesRead / pageTotal };
    });
}

/** Önceki ya da sonraki bölüm. Bölümün ortasındayken "önceki" o bölümün başıdır. */
export function neighborChapter<T extends { startPage: number }>(chapters: T[], page: number, delta: 1 | -1): T | null {
  return (delta === 1 ? chapters.find((c) => c.startPage > page) : chapters.findLast((c) => c.startPage < page)) ?? null;
}

/** Sayfanın içinde bulunduğu en alt düzey bölüm; ilk bölümden önceki sayfalarda null. */
export function chapterAt<T extends { startPage: number; endPage: number }>(chapters: T[], page: number): T | null {
  return chapters.findLast((chapter) => chapter.startPage <= page && page <= chapter.endPage) ?? null;
}
