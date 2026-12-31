import type { Book } from '../../types/models.ts';

export function summarize(books: Book[]) {
  const count = (predicate: (book: Book) => boolean) => books.filter(predicate).length;
  return {
    total: books.length,
    unread: count((b) => b.readingStatus === 'unread'),
    reading: count((b) => b.readingStatus === 'reading'),
    completed: count((b) => b.readingStatus === 'completed'),
    later: count((b) => b.readingStatus === 'later'),
    favorites: count((b) => b.isFavorite),
    totalBytes: books.reduce((sum, b) => sum + b.fileSize, 0),
  };
}

/** Ana sayfada "devam et" için: en son açılan, yoksa "Okunuyor" işaretli en yeni kitap. */
export function continueBook(books: Book[]): Book | null {
  const candidates = books.filter((b) => b.readingStatus !== 'completed');
  const opened = candidates.filter((b) => b.lastOpenedAt).sort((a, b) => b.lastOpenedAt! - a.lastOpenedAt!);
  return opened[0] ?? candidates.find((b) => b.readingStatus === 'reading') ?? null;
}
