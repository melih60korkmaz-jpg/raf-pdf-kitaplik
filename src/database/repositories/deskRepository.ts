import type { BookReview, Quote, Summary, Word } from '../../types/models.ts';
import type { SqlDb, SqlValue } from '../types.ts';

export interface DeskRecords {
  summaries: Summary;
  quotes: Quote;
  words: Word;
  reviews: BookReview;
}
export type DeskKind = keyof DeskRecords;

/** Alan → sütun. Tablo ve sütun adları yalnızca buradan gelir, dışarıdan ad kabul edilmez. */
const TABLES: { [K in DeskKind]: { table: string; columns: Record<keyof DeskRecords[K], string> } } = {
  summaries: {
    table: 'summaries',
    columns: { id: 'id', bookId: 'book_id', title: 'title', content: 'content', createdAt: 'created_at', updatedAt: 'updated_at' },
  },
  quotes: {
    table: 'quotes',
    columns: {
      id: 'id', bookId: 'book_id', pageNumber: 'page_number', text: 'text', comment: 'personal_comment', color: 'color',
      isFavorite: 'is_favorite', createdAt: 'created_at', updatedAt: 'updated_at',
    },
  },
  words: {
    table: 'vocabulary',
    columns: {
      id: 'id', bookId: 'book_id', pageNumber: 'page_number', word: 'word', meaning: 'meaning', example: 'example',
      comment: 'personal_comment', category: 'category', isFavorite: 'is_favorite', createdAt: 'created_at', updatedAt: 'updated_at',
    },
  },
  reviews: {
    table: 'book_reviews',
    columns: {
      id: 'id', bookId: 'book_id', rating: 'rating', comment: 'comment', strengths: 'strengths', weaknesses: 'weaknesses',
      favoriteChapter: 'favorite_chapter', reread: 'reread', createdAt: 'created_at', updatedAt: 'updated_at',
    },
  },
};
export const DESK_KINDS = Object.keys(TABLES) as DeskKind[];

/** Yeniden eskiye; `bookId` null ise bütün kitaplar. */
export async function listRecords<K extends DeskKind>(db: SqlDb, kind: K, bookId: string | null): Promise<DeskRecords[K][]> {
  const { table, columns } = TABLES[kind];
  const fields = Object.entries(columns).map(([field, column]) => `${column} AS ${field}`).join(', ');
  const rows = await db.getAllAsync<Record<string, SqlValue>>(
    `SELECT ${fields} FROM ${table} WHERE ? IS NULL OR book_id = ? ORDER BY created_at DESC, id DESC`,
    [bookId, bookId],
  );
  return rows.map((row) => ('isFavorite' in row ? { ...row, isFavorite: row.isFavorite === 1 } : { ...row })) as unknown as DeskRecords[K][];
}

async function write<K extends DeskKind>(db: SqlDb, kind: K, record: DeskRecords[K], conflict: (columns: string[]) => string): Promise<void> {
  const { table, columns } = TABLES[kind];
  const entries = Object.entries(columns) as [keyof DeskRecords[K], string][];
  const names = entries.map(([, column]) => column);
  await db.runAsync(
    `INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map(() => '?').join(',')}) ${conflict(names)}`,
    entries.map(([field]) => {
      const value = record[field] as SqlValue | boolean | undefined;
      return typeof value === 'boolean' ? Number(value) : (value ?? null);
    }),
  );
}

/** Aynı kimlik varsa günceller, yoksa ekler. */
export const saveRecord = <K extends DeskKind>(db: SqlDb, kind: K, record: DeskRecords[K]) =>
  write(db, kind, record, (names) => `ON CONFLICT(id) DO UPDATE SET ${names.filter((n) => n !== 'id').map((n) => `${n} = excluded.${n}`).join(', ')}`);

/** Yalnızca yoksa ekler; var olan kayıt (kitap başına tek değerlendirme dahil) korunur. */
export const insertRecord = <K extends DeskKind>(db: SqlDb, kind: K, record: DeskRecords[K]) =>
  write(db, kind, record, () => 'ON CONFLICT DO NOTHING');

export async function deleteRecord(db: SqlDb, kind: DeskKind, id: string): Promise<void> {
  await db.runAsync(`DELETE FROM ${TABLES[kind].table} WHERE id = ?`, [id]);
}

export type DeskCounts = Record<'summaries' | 'notes' | 'quotes' | 'chapters' | 'words' | 'sessions' | 'bookmarks' | 'highlights' | 'rating', number>;

export async function deskCounts(db: SqlDb, bookId: string): Promise<DeskCounts> {
  const count = (table: string, name: string) => `(SELECT COUNT(*) FROM ${table} WHERE book_id = books.id) AS ${name}`;
  const row = await db.getFirstAsync<DeskCounts>(
    `SELECT ${count('summaries', 'summaries')}, ${count('notes', 'notes')}, ${count('quotes', 'quotes')},
       ${count('chapters', 'chapters')}, ${count('vocabulary', 'words')}, ${count('reading_sessions', 'sessions')},
       ${count('bookmarks', 'bookmarks')}, ${count('highlights', 'highlights')},
       COALESCE((SELECT rating FROM book_reviews WHERE book_id = books.id), 0) AS rating
     FROM books WHERE id = ?`,
    [bookId],
  );
  return { ...row! };
}
