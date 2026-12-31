import { ORIGINAL_THEME, type ReadingTheme } from '../../services/pdf/readingTheme.ts';
import type { SqlDb } from '../types.ts';

export async function listThemes(db: SqlDb): Promise<ReadingTheme[]> {
  const rows = await db.getAllAsync<{ id: string; name: string; background: string; text_color: string }>(
    'SELECT * FROM custom_themes ORDER BY created_at, id',
    [],
  );
  return rows.map((r) => ({ id: r.id, name: r.name, background: r.background, text: r.text_color, custom: true }));
}

export async function saveTheme(db: SqlDb, theme: ReadingTheme, now = Date.now()): Promise<void> {
  await db.runAsync(
    `INSERT INTO custom_themes (id, name, background, text_color, created_at) VALUES (?,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, background = excluded.background, text_color = excluded.text_color`,
    [theme.id, theme.name, theme.background, theme.text, now],
  );
}

/** Silinen temayı kullanan kitaplar genel temaya, genel tema ise özgün beyaza döner. */
export async function deleteTheme(db: SqlDb, id: string): Promise<void> {
  await db.runAsync('UPDATE books SET reading_theme = NULL WHERE reading_theme = ?', [id]);
  await db.runAsync("UPDATE settings SET value = ? WHERE key = 'readingTheme' AND value = ?", [JSON.stringify(ORIGINAL_THEME), JSON.stringify(id)]);
  await db.runAsync('DELETE FROM custom_themes WHERE id = ?', [id]);
}
