import type { SqlDb } from './types.ts';

/** Ya hepsi yazılır ya hiçbiri. İç içe çağrılmaz. */
export async function transaction<T>(db: SqlDb, work: () => Promise<T>): Promise<T> {
  await db.execAsync('BEGIN IMMEDIATE');
  try {
    const result = await work();
    await db.execAsync('COMMIT');
    return result;
  } catch (error) {
    await db.execAsync('ROLLBACK').catch(() => {});
    throw error;
  }
}
