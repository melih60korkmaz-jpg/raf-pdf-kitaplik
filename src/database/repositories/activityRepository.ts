import type { Activity } from '../../types/models.ts';
import type { SqlDb } from '../types.ts';

/** Yeniden eskiye; `bookId` null ise bütün kitaplar. */
export async function listActivities(db: SqlDb, bookId: string | null, limit: number): Promise<Activity[]> {
  return db.getAllAsync<Activity>(
    `SELECT id, book_id AS bookId, type, page_number AS pageNumber, description, created_at AS createdAt
     FROM reading_activities WHERE ? IS NULL OR book_id = ? ORDER BY created_at DESC, id LIMIT ?`,
    [bookId, bookId, limit],
  );
}
