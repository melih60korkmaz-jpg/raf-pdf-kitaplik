import type { Chapter } from '../../types/models.ts';
import { createId } from '../../utils/format.ts';
import type { SqlDb } from '../types.ts';

/** `bookId` null ise bütün kitapların bölümleri. */
export async function listChapters(db: SqlDb, bookId: string | null): Promise<Chapter[]> {
  return db.getAllAsync<Chapter>(
    `SELECT id, book_id AS bookId, title, start_page AS startPage, depth, sort_order AS sortOrder, created_at AS createdAt
     FROM chapters WHERE ? IS NULL OR book_id = ? ORDER BY start_page, depth, sort_order`,
    [bookId, bookId],
  );
}

/**
 * PDF'in kendi içindekiler listesini bölüm olarak kaydeder. Kitap başına bir kez yapılır;
 * sonradan silinen veya adı değiştirilen bölümler geri gelmez.
 */
export async function importOutline(
  db: SqlDb,
  bookId: string,
  items: { title: string; page: number; depth: number }[],
  now = Date.now(),
): Promise<void> {
  const book = await db.getFirstAsync<{ chapters_imported: number }>('SELECT chapters_imported FROM books WHERE id = ?', [bookId]);
  if (!book || book.chapters_imported) return;
  // Tek komut: ya hepsi yazılır ya hiçbiri. Kimlikler sabit olduğu için yinelenirse çoğalmaz.
  await db.runAsync(
    `INSERT OR IGNORE INTO chapters (id, book_id, title, start_page, depth, sort_order, created_at)
     SELECT ? || ':' || key, ?, json_extract(value, '$.title'), json_extract(value, '$.page'), json_extract(value, '$.depth'), key, ?
     FROM json_each(?)`,
    [bookId, bookId, now, JSON.stringify(items)],
  );
  await db.runAsync('UPDATE books SET chapters_imported = 1 WHERE id = ?', [bookId]);
}

export async function addChapter(db: SqlDb, bookId: string, title: string, startPage: number, depth: number): Promise<void> {
  await db.runAsync(
    'INSERT INTO chapters (id, book_id, title, start_page, depth, sort_order, created_at) VALUES (?,?,?,?,?,?,?)',
    [createId(), bookId, title, startPage, depth, 0, Date.now()],
  );
}

export async function updateChapter(db: SqlDb, id: string, title: string, startPage: number): Promise<void> {
  await db.runAsync('UPDATE chapters SET title = ?, start_page = ? WHERE id = ?', [title, startPage, id]);
}

export async function deleteChapter(db: SqlDb, id: string): Promise<void> {
  await db.runAsync('DELETE FROM chapters WHERE id = ?', [id]);
}

export async function listReadPages(db: SqlDb, bookId: string): Promise<number[]> {
  const rows = await db.getAllAsync<{ page: number }>('SELECT page FROM read_pages WHERE book_id = ? ORDER BY page', [bookId]);
  return rows.map((row) => row.page);
}

export async function markPagesRead(db: SqlDb, bookId: string, pages: number[], now = Date.now()): Promise<void> {
  await db.runAsync('INSERT OR IGNORE INTO read_pages (book_id, page, read_at) SELECT ?, value, ? FROM json_each(?)', [
    bookId, now, JSON.stringify(pages),
  ]);
}
