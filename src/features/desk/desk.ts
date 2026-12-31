import type { Book, Note, Quote, Summary, Word } from '../../types/models.ts';
import { formatDate } from '../../utils/format.ts';
import { searchKey, trCompare } from '../../utils/turkish.ts';

/** Arama metninin bütün sözcükleri alanların birinde geçmeli. */
export function matches(query: string, ...fields: (string | null)[]): boolean {
  const text = searchKey(fields.filter(Boolean).join(' '));
  return searchKey(query).split(/\s+/).every((part) => text.includes(part));
}

export const searchNotes = (notes: Note[], query: string) =>
  notes.filter((n) => matches(query, n.title, n.content, n.selectedText));

export const searchQuotes = (quotes: Quote[], query: string, favorites: boolean) =>
  quotes.filter((q) => (!favorites || q.isFavorite) && matches(query, q.text, q.comment));

export interface WordFilter {
  query: string;
  favorites: boolean;
  category: string | null;
  bookId: string | null;
  sort: 'alphabet' | 'recent';
}

export function filterWords(words: Word[], filter: WordFilter): Word[] {
  const found = words.filter(
    (w) =>
      (!filter.favorites || w.isFavorite) &&
      (filter.category === null || w.category === filter.category) &&
      (filter.bookId === null || w.bookId === filter.bookId) &&
      matches(filter.query, w.word, w.meaning, w.example, w.comment),
  );
  return filter.sort === 'alphabet' ? found.sort((a, b) => trCompare(a.word, b.word)) : found;
}

export const wordCategories = (words: Word[]) =>
  [...new Set(words.map((w) => w.category).filter(Boolean))].sort(trCompare);

/** Seçimden kelime: çevresindeki noktalama ve tırnaklar atılır. */
export const cleanWord = (text: string) => text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

/** Kelimenin sayfada geçtiği cümle; örnek cümle olarak önerilir. */
export function exampleSentence(sentences: string[], word: string): string {
  const key = searchKey(word);
  const found = sentences.filter((s) => searchKey(s).includes(key));
  // "at" ararken "saat" değil, sözcüğün kendisiyle başlayan cümle yeğlenir.
  return found.find((s) => searchKey(s).split(/[^\p{L}\p{N}]+/u).some((part) => part.startsWith(key))) ?? found[0] ?? '';
}

export function summariesText(book: Book, summaries: Summary[]): string {
  const parts = summaries.map((s) => `${s.title}\n${formatDate(s.createdAt)}\n\n${s.content}`);
  return [`${book.title}\n${book.author}`, ...parts].join('\n\n———\n\n') + '\n';
}

/** "5.3.2026" → o günün öğlesi; geçersiz veya gelecekteki tarih null. */
export function parseDate(text: string, now = Date.now()): number | null {
  const [, day, month, year] = text.trim().match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/)?.map(Number) ?? [];
  if (!year) return null;
  const date = new Date(year, month - 1, day, 12);
  if (date.getMonth() !== month - 1 || date.getDate() !== day || year < 1900) return null;
  return new Date(year, month - 1, day).getTime() <= now ? Math.min(date.getTime(), now) : null;
}

export const shortDate = (time: number) => {
  const d = new Date(time);
  return [d.getDate(), d.getMonth() + 1].map((n) => String(n).padStart(2, '0')).join('.') + `.${d.getFullYear()}`;
};
