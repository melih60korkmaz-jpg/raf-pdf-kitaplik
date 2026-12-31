import { listBooks } from '../../database/repositories/bookRepository.ts';
import { listFolders } from '../../database/repositories/folderRepository.ts';
import { collectRecords, type BookRecords } from '../../database/repositories/recordsRepository.ts';
import { listSessions } from '../../database/repositories/sessionRepository.ts';
import type { SqlDb } from '../../database/types.ts';
import { STATUS_LABELS } from '../../constants/labels.ts';
import { chapterAt, chapterProgress } from '../../features/chapters/chapters.ts';
import { percent } from '../../features/pdf-reader/scrub.ts';
import { folderPath } from '../../features/library/folders.ts';
import { formatDuration } from '../../features/statistics/reading.ts';
import type { Book } from '../../types/models.ts';
import { formatDate, formatTime } from '../../utils/format.ts';

export type ExportKind =
  | 'info' | 'summaries' | 'notes' | 'quotes' | 'highlights' | 'chapters' | 'bookmarks' | 'words' | 'review' | 'history' | 'statistics';

export const EXPORT_KINDS: { key: ExportKind; title: string }[] = [
  { key: 'info', title: 'Kitap bilgileri' },
  { key: 'summaries', title: 'Özetler' },
  { key: 'notes', title: 'Notlar' },
  { key: 'quotes', title: 'Alıntılar' },
  { key: 'highlights', title: 'Vurgular' },
  { key: 'chapters', title: 'Bölümler' },
  { key: 'bookmarks', title: 'Yer imleri' },
  { key: 'words', title: 'Kelimeler' },
  { key: 'review', title: 'Değerlendirme' },
  { key: 'history', title: 'Okuma geçmişi' },
  { key: 'statistics', title: 'İstatistikler' },
];

export interface ExportBook {
  book: Book;
  folder: string;
  records: BookRecords;
}

export async function collectExport(db: SqlDb, bookId: string | null): Promise<ExportBook[]> {
  const folders = await listFolders(db);
  const sessions = await listSessions(db);
  const books = (await listBooks(db)).filter((b) => bookId === null || b.id === bookId);
  const result: ExportBook[] = [];
  for (const book of books) {
    const records = await collectRecords(db, book.id);
    result.push({
      book,
      folder: folderPath(folders, book.collectionId).map((f) => f.name).join(' › '),
      records: { ...records, sessions: sessions.filter((s) => s.bookId === book.id) },
    });
  }
  return result;
}

/** TXT, Markdown ve PDF aynı bloklardan üretilir. */
export interface Block {
  style: 'title' | 'section' | 'item' | 'text' | 'quote' | 'meta';
  text: string;
}

const REREAD = { yes: 'Evet', maybe: 'Belki', no: 'Hayır' } as const;

export function exportBlocks(books: ExportBook[], kinds: ReadonlySet<ExportKind>): Block[] {
  return books.flatMap((item) => bookBlocks(item, kinds));
}

function bookBlocks({ book, folder, records }: ExportBook, kinds: ReadonlySet<ExportKind>): Block[] {
  const blocks: Block[] = [{ style: 'title', text: book.title }, { style: 'meta', text: book.author }];
  const add = (style: Block['style'], text: string | null | undefined) => {
    if (text?.trim()) blocks.push({ style, text: text.trim() });
  };
  // Kitap hiç açılmadıysa sayfa sayısı bilinmez; kayıtların ulaştığı son sayfa yeter.
  const paged = [records.notes, records.highlights, records.desk.quotes ?? []].flat().map((r) => r.pageNumber);
  const lastPage = book.pageCount ?? Math.max(1, ...paged, ...records.chapters.map((c) => c.startPage));
  const chapters = chapterProgress(records.chapters, lastPage, new Set());
  const place = (page: number, time: number) =>
    [`Sayfa ${page}`, chapterAt(chapters, page)?.title, formatDate(time)].filter(Boolean).join(' · ');
  const section = <T>(kind: ExportKind, items: T[] | undefined, write: (item: T) => void) => {
    if (!kinds.has(kind) || !items?.length) return;
    add('section', EXPORT_KINDS.find((k) => k.key === kind)!.title);
    items.forEach(write);
  };
  const { desk } = records;

  section('info', [book], () => {
    add('text', `Durum: ${STATUS_LABELS[book.readingStatus]}`);
    if (folder) add('text', `Klasör: ${folder}`);
    if (book.pageCount) add('text', `Sayfa sayısı: ${book.pageCount}`);
    add('text', `Eklenme: ${formatDate(book.addedAt)}`);
    if (book.completedAt) add('text', `Tamamlanma: ${formatDate(book.completedAt)}`);
    if (book.isFavorite) add('text', 'Favori');
  });
  section('review', desk.reviews, (r) => {
    if (r.rating) add('text', `Puan: ${r.rating} / 5`);
    add('text', r.comment);
    if (r.strengths) add('text', `Güçlü yanları: ${r.strengths}`);
    if (r.weaknesses) add('text', `Zayıf yanları: ${r.weaknesses}`);
    if (r.favoriteChapter) add('text', `En sevilen bölüm: ${r.favoriteChapter}`);
    if (r.reread) add('text', `Yeniden okunur mu: ${REREAD[r.reread]}`);
  });
  section('summaries', desk.summaries && [...desk.summaries].reverse(), (s) => {
    add('item', s.title);
    add('meta', formatDate(s.createdAt));
    add('text', s.content);
  });
  section('notes', records.notes, (n) => {
    add('item', n.title);
    add('meta', place(n.pageNumber, n.createdAt));
    add('quote', n.selectedText);
    add('text', n.content);
  });
  const byPage = <T extends { pageNumber: number }>(items?: T[]) => items && [...items].sort((a, b) => a.pageNumber - b.pageNumber);
  section('quotes', byPage(desk.quotes), (q) => {
    add('quote', q.text);
    add('meta', place(q.pageNumber, q.createdAt));
    add('text', q.comment);
  });
  section('highlights', records.highlights, (h) => {
    add('quote', h.selectedText);
    add('meta', place(h.pageNumber, h.createdAt));
  });
  section('chapters', chapters, (c) => add('text', `${'– '.repeat(c.depth)}${c.title} · sayfa ${c.startPage}`));
  section('bookmarks', records.bookmarks, (b) => add('text', `Sayfa ${b.pageNumber}${b.title ? ` · ${b.title}` : ''}`));
  section('words', desk.words, (w) => {
    add('item', w.word);
    add('meta', [`Sayfa ${w.pageNumber}`, w.category].filter(Boolean).join(' · '));
    add('text', w.meaning);
    add('quote', w.example);
    add('text', w.comment);
  });
  section('history', records.sessions, (s) => {
    const pages = s.startPage && s.endPage ? ` · sayfa ${s.startPage}–${s.endPage}` : '';
    add('text', `${formatDate(s.startedAt)} ${formatTime(s.startedAt)} · ${formatDuration(s.duration)}${pages}`);
  });
  section('statistics', [records.sessions], (sessions) => {
    const total = sessions.reduce((sum, s) => sum + s.duration, 0);
    add('text', `İlerleme: ${percent(book.progress)}`);
    add('text', `Okunan farklı sayfa: ${records.readPages.length}`);
    add('text', `Toplam okuma süresi: ${formatDuration(total)}`);
    add('text', `Okuma oturumu: ${sessions.length}`);
    if (sessions.length) add('text', `En uzun oturum: ${formatDuration(Math.max(...sessions.map((s) => s.duration)))}`);
  });
  return blocks;
}
