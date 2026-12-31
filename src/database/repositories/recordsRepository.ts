import type { Bookmark, Chapter, Highlight, Note, ReadingSession } from '../../types/models.ts';
import type { Rect } from '../../services/pdf/protocol.ts';
import { createId } from '../../utils/format.ts';
import type { SqlDb } from '../types.ts';
import { listChapters, listReadPages, markPagesRead } from './chapterRepository.ts';
import { DESK_KINDS, insertRecord, listRecords, type DeskKind, type DeskRecords } from './deskRepository.ts';
import { listBookmarks, listHighlights, listNotes } from './marksRepository.ts';
import { insertSession } from './sessionRepository.ts';

/** Bir kitaba bağlı bütün kayıtlar. */
export interface BookRecords {
  bookmarks: Bookmark[];
  notes: Note[];
  highlights: Highlight[];
  chapters: Chapter[];
  readPages: number[];
  sessions: ReadingSession[];
  desk: { [K in DeskKind]?: DeskRecords[K][] };
}

/** Okuma oturumları dışında her şey. */
export async function collectRecords(db: SqlDb, bookId: string): Promise<BookRecords> {
  const list = async <K extends DeskKind>(kind: K) => [kind, await listRecords(db, kind, bookId)];
  return {
    bookmarks: await listBookmarks(db, bookId),
    notes: await listNotes(db, bookId),
    highlights: await listHighlights(db, bookId),
    chapters: await listChapters(db, bookId),
    readPages: await listReadPages(db, bookId),
    sessions: [],
    desk: Object.fromEntries(await Promise.all(DESK_KINDS.map(list))),
  };
}

/** Kayıtları `bookId` kitabına ekler. Kimliği zaten bulunan kayda dokunulmaz. */
export async function insertRecords(db: SqlDb, bookId: string, records: BookRecords, readAt: number): Promise<void> {
  for (const m of records.bookmarks) {
    await db.runAsync('INSERT OR IGNORE INTO bookmarks (id, book_id, page_number, title, created_at) VALUES (?,?,?,?,?)', [
      m.id, bookId, m.pageNumber, m.title, m.createdAt,
    ]);
  }
  for (const n of records.notes) {
    await db.runAsync(
      `INSERT OR IGNORE INTO notes (id, book_id, page_number, title, content, color, selected_text, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      // Eski yedeklerde başlık ve renk yoktur.
      [n.id, bookId, n.pageNumber, n.title ?? '', n.content, n.color ?? null, n.selectedText, n.createdAt, n.updatedAt],
    );
  }
  for (const h of records.highlights) {
    await db.runAsync(
      'INSERT OR IGNORE INTO highlights (id, book_id, page_number, selected_text, color, position, created_at) VALUES (?,?,?,?,?,?,?)',
      [h.id, bookId, h.pageNumber, h.selectedText, h.color, h.position, h.createdAt],
    );
  }
  for (const c of records.chapters) {
    await db.runAsync(
      'INSERT OR IGNORE INTO chapters (id, book_id, title, start_page, depth, sort_order, created_at) VALUES (?,?,?,?,?,?,?)',
      [c.id, bookId, c.title, c.startPage, c.depth, c.sortOrder, c.createdAt],
    );
  }
  if (records.readPages.length) await markPagesRead(db, bookId, records.readPages, readAt);
  for (const s of records.sessions) await insertSession(db, { ...s, bookId });
  const insertDesk = async <K extends DeskKind>(kind: K) => {
    for (const record of records.desk[kind] ?? []) await insertRecord(db, kind, { ...record, bookId });
  };
  for (const kind of DESK_KINDS) await insertDesk(kind);
}

type Turn = 0 | 90 | 180 | 270;

/** Sayfa düzeni değişince kayıtların yeni yeri. */
export interface PageChange {
  /** Asıl sayfa → yeni sayfa. Bulunmayan sayfa çıkarılmıştır. */
  pages: ReadonlyMap<number, number>;
  turns: ReadonlyMap<number, Turn>;
}

/** Sayfaya oranlı dikdörtgenleri sayfayla birlikte saat yönünde döndürür. */
export function turnRects(rects: Rect[], turn: Turn): Rect[] {
  if (!turn) return rects;
  const turned = rects.map(({ x, y, w, h }) => ({ x: 1 - y - h, y: x, w: h, h: w }));
  return turnRects(turned, (turn - 90) as Turn);
}

/**
 * Kayıtları yeni sayfa düzenine taşır. Çıkarılan sayfanın yer imi, notu, alıntısı ve kelimesi `keepAll` ise
 * kalan en yakın sayfaya geçer, değilse alınmaz. Vurgu yalnızca kendi sayfasıyla yaşar.
 */
export function remapRecords(records: BookRecords, { pages, turns }: PageChange, keepAll: boolean): BookRecords {
  const kept = [...pages.keys()].sort((a, b) => a - b);
  const nearest = (page: number) => kept.reduce((best, p) => (Math.abs(p - page) < Math.abs(best - page) ? p : best), kept[0]);
  const paged = <T extends { pageNumber: number }>(items: T[] = []): T[] =>
    items.flatMap((item) => {
      const page = pages.get(item.pageNumber) ?? (keepAll && kept.length ? pages.get(nearest(item.pageNumber)) : undefined);
      return page === undefined ? [] : [{ ...item, pageNumber: page }];
    });
  return {
    ...records,
    bookmarks: paged(records.bookmarks),
    notes: paged(records.notes),
    highlights: records.highlights.flatMap((h) =>
      pages.has(h.pageNumber)
        ? [{ ...h, pageNumber: pages.get(h.pageNumber)!, position: JSON.stringify(turnRects(JSON.parse(h.position), turns.get(h.pageNumber) ?? 0)) }]
        : [],
    ),
    // İlk sayfası çıkarılan bölüm, kendisinden kalan ilk sayfadan başlar; hiç sayfası kalmayan bölüm düşer.
    chapters: records.chapters.flatMap((c) => {
      const end = Math.min(...records.chapters.filter((o) => o.startPage > c.startPage && o.depth <= c.depth).map((o) => o.startPage));
      const start = kept.find((p) => p >= c.startPage && p < end);
      return start === undefined ? [] : [{ ...c, startPage: pages.get(start)! }];
    }),
    readPages: records.readPages.flatMap((p) => pages.get(p) ?? []),
    desk: { ...records.desk, quotes: paged(records.desk.quotes), words: paged(records.desk.words) },
  };
}

/** Başka bir kitaba eklenecek kayıtlar kendi kimliklerini alır. */
export function withFreshIds(records: BookRecords): BookRecords {
  const fresh = <T extends { id: string }>(items: T[] = []): T[] => items.map((item) => ({ ...item, id: createId() }));
  const { desk } = records;
  return {
    bookmarks: fresh(records.bookmarks),
    notes: fresh(records.notes),
    highlights: fresh(records.highlights),
    chapters: fresh(records.chapters),
    readPages: records.readPages,
    sessions: fresh(records.sessions),
    desk: { summaries: fresh(desk.summaries), quotes: fresh(desk.quotes), words: fresh(desk.words), reviews: fresh(desk.reviews) },
  };
}

/** Sayfaya bağlı kayıtları siler; özet, değerlendirme ve oturumlar kalır. */
export async function clearPagedRecords(db: SqlDb, bookId: string): Promise<void> {
  for (const table of ['bookmarks', 'notes', 'highlights', 'chapters', 'read_pages', 'quotes', 'vocabulary']) {
    await db.runAsync(`DELETE FROM ${table} WHERE book_id = ?`, [bookId]);
  }
}
