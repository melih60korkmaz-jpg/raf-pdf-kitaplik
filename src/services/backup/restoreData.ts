import { findByHash, insertBook, listBooks } from '../../database/repositories/bookRepository.ts';
import { listChapters, listReadPages, markPagesRead } from '../../database/repositories/chapterRepository.ts';
import { DESK_KINDS, listRecords, saveRecord, type DeskKind } from '../../database/repositories/deskRepository.ts';
import { listFolders } from '../../database/repositories/folderRepository.ts';
import { listBookmarks, listHighlights, listNotes } from '../../database/repositories/marksRepository.ts';
import { listSessions } from '../../database/repositories/sessionRepository.ts';
import { listThemes, saveTheme } from '../../database/repositories/themeRepository.ts';
import { parseHex } from '../pdf/readingTheme.ts';
import type { SqlDb } from '../../database/types.ts';
import type { Manifest } from './backupFormat.ts';

/** Dosyası yedeklenmeyen kitabın kayıtları da alınmaz. */
async function collectDesk(db: SqlDb, books: Set<string>): Promise<Manifest['desk']> {
  const collect = async <K extends DeskKind>(kind: K) => [kind, (await listRecords(db, kind, null)).filter((r) => books.has(r.bookId))];
  return Object.fromEntries(await Promise.all(DESK_KINDS.map(collect)));
}

export async function collectManifest(db: SqlDb, sizeOf: (path: string) => number | null): Promise<Manifest> {
  const folders = await listFolders(db);
  const books = await listBooks(db);
  const sessions = await listSessions(db);
  const manifest: Manifest = {
    version: 1, createdAt: Date.now(), folders, books: [], bookmarks: [], notes: [], highlights: [], sessions, files: [],
    themes: await listThemes(db), chapters: [], readPages: {},
  };
  for (const book of books) {
    const size = sizeOf(book.filePath);
    if (size === null) continue; // Dosyası kayıp kitap yedeklenmez.
    manifest.books.push(book);
    manifest.files.push({ path: book.filePath, size });
    const cover = book.coverUri ? sizeOf(book.coverUri) : null;
    if (cover !== null) manifest.files.push({ path: book.coverUri!, size: cover });
    manifest.bookmarks.push(...(await listBookmarks(db, book.id)));
    manifest.notes.push(...(await listNotes(db, book.id)));
    manifest.highlights.push(...(await listHighlights(db, book.id)));
    manifest.chapters!.push(...(await listChapters(db, book.id)));
    manifest.readPages![book.id] = await listReadPages(db, book.id);
  }
  manifest.desk = await collectDesk(db, new Set(manifest.books.map((b) => b.id)));
  return manifest;
}

/**
 * Yedekteki kayıtları mevcut kitaplığa ekler; hiçbir şeyi silmez veya üzerine yazmaz.
 * Aynı içerikli kitap zaten varsa atlanır. Dosyalar çağrıdan önce yerine konmuş olmalıdır.
 */
export async function restoreRecords(db: SqlDb, manifest: Manifest): Promise<{ added: number; skipped: number }> {
  const run = (sql: string, params: (string | number | null)[]) => db.runAsync(sql, params);
  const existingThemes = new Set((await listThemes(db)).map((t) => t.id));
  for (const theme of manifest.themes ?? []) {
    const background = parseHex(String(theme.background));
    const text = parseHex(String(theme.text));
    if (!existingThemes.has(theme.id) && background && text) await saveTheme(db, { ...theme, background, text });
  }
  const existingFolders = new Set((await listFolders(db)).map((f) => f.id));
  for (const f of manifest.folders) {
    if (!existingFolders.has(f.id)) {
      await run('INSERT INTO collections (id, name, created_at) VALUES (?,?,?)', [f.id, f.name, f.createdAt]);
    }
  }
  // Üst klasör bağlantıları, tüm klasörler var olduktan sonra kurulur.
  for (const f of manifest.folders) {
    if (!existingFolders.has(f.id) && f.parentId) {
      await run('UPDATE collections SET parent_id = ? WHERE id = ?', [f.parentId, f.id]);
    }
  }
  const restored = new Set<string>();
  let skipped = 0;
  const ids = new Set((await listBooks(db)).map((b) => b.id));
  for (const book of manifest.books) {
    if (ids.has(book.id) || (await findByHash(db, book.contentHash))) {
      skipped++;
      continue;
    }
    await insertBook(db, book);
    restored.add(book.id);
  }
  for (const m of manifest.bookmarks.filter((x) => restored.has(x.bookId))) {
    await run('INSERT OR IGNORE INTO bookmarks (id, book_id, page_number, title, created_at) VALUES (?,?,?,?,?)', [
      m.id, m.bookId, m.pageNumber, m.title, m.createdAt,
    ]);
  }
  for (const n of manifest.notes.filter((x) => restored.has(x.bookId))) {
    await run('INSERT OR IGNORE INTO notes (id, book_id, page_number, title, content, color, selected_text, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)', [
      n.id, n.bookId, n.pageNumber, n.title ?? '', n.content, n.color ?? null, n.selectedText, n.createdAt, n.updatedAt,
    ]);
  }
  for (const h of manifest.highlights.filter((x) => restored.has(x.bookId))) {
    await run('INSERT OR IGNORE INTO highlights VALUES (?,?,?,?,?,?,?)', [
      h.id, h.bookId, h.pageNumber, h.selectedText, h.color, h.position, h.createdAt,
    ]);
  }
  for (const c of (manifest.chapters ?? []).filter((x) => restored.has(x.bookId))) {
    await run('INSERT OR IGNORE INTO chapters (id, book_id, title, start_page, depth, sort_order, created_at) VALUES (?,?,?,?,?,?,?)', [
      c.id, c.bookId, c.title, c.startPage, c.depth, c.sortOrder, c.createdAt,
    ]);
  }
  for (const id of restored) await markPagesRead(db, id, manifest.readPages?.[id] ?? [], manifest.createdAt);
  for (const s of manifest.sessions.filter((x) => restored.has(x.bookId))) {
    await run('INSERT OR IGNORE INTO reading_sessions VALUES (?,?,?,?,?,?)', [
      s.id, s.bookId, s.startedAt, s.endedAt, s.duration, s.pagesRead,
    ]);
  }
  const restoreDesk = async <K extends DeskKind>(kind: K) => {
    for (const record of manifest.desk?.[kind] ?? []) if (restored.has(record.bookId)) await saveRecord(db, kind, record);
  };
  for (const kind of DESK_KINDS) await restoreDesk(kind);
  return { added: restored.size, skipped };
}
