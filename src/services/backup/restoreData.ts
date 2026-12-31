import { findByHash, insertBook, listBooks } from '../../database/repositories/bookRepository.ts';
import { DESK_KINDS } from '../../database/repositories/deskRepository.ts';
import { listFolders } from '../../database/repositories/folderRepository.ts';
import { collectRecords, insertRecords, withFreshIds, type BookRecords } from '../../database/repositories/recordsRepository.ts';
import { listSessions } from '../../database/repositories/sessionRepository.ts';
import { listThemes, saveTheme } from '../../database/repositories/themeRepository.ts';
import { transaction } from '../../database/transaction.ts';
import type { SqlDb } from '../../database/types.ts';
import type { Book } from '../../types/models.ts';
import { createId } from '../../utils/format.ts';
import { parseHex } from '../pdf/readingTheme.ts';
import { copyBytes, type Manifest, type Reader, type Writer } from './backupFormat.ts';

export interface FileInfo {
  size: number;
  hash: string;
}

/** `inspect` dosya yoksa null verir. Dosyası kayıp kitaplar yedeklenemez, `missing` ile bildirilir. */
export async function collectManifest(
  db: SqlDb,
  inspect: (path: string) => Promise<FileInfo | null>,
  onProgress: (done: number) => void = () => {},
): Promise<{ manifest: Manifest; missing: string[] }> {
  const books = await listBooks(db);
  const manifest: Manifest = {
    version: 1, createdAt: Date.now(), folders: await listFolders(db), books: [], bookmarks: [], notes: [], highlights: [],
    sessions: [], files: [], themes: await listThemes(db), chapters: [], readPages: {}, desk: {},
  };
  const missing: string[] = [];
  const desk = Object.fromEntries(DESK_KINDS.map((kind) => [kind, []])) as unknown as Required<BookRecords['desk']>;
  for (const [index, book] of books.entries()) {
    onProgress(index / books.length);
    const file = await inspect(book.filePath);
    if (!file) {
      missing.push(book.title);
      continue;
    }
    manifest.books.push(book);
    manifest.files.push({ path: book.filePath, ...file });
    const cover = book.coverUri ? await inspect(book.coverUri) : null;
    if (cover) manifest.files.push({ path: book.coverUri!, ...cover });
    const records = await collectRecords(db, book.id);
    manifest.bookmarks.push(...records.bookmarks);
    manifest.notes.push(...records.notes);
    manifest.highlights.push(...records.highlights);
    manifest.chapters!.push(...records.chapters);
    manifest.readPages![book.id] = records.readPages;
    for (const kind of DESK_KINDS) (desk[kind] as unknown[]).push(...(records.desk[kind] ?? []));
  }
  manifest.desk = desk;
  const included = new Set(manifest.books.map((b) => b.id));
  manifest.sessions = (await listSessions(db)).filter((s) => included.has(s.bookId));
  return { manifest, missing };
}

/** Yedekteki bir kitabın kayıtları. Eski yedeklerde bazı alanlar bulunmaz. */
function recordsOf(manifest: Manifest, bookId: string): BookRecords {
  const own = <T extends { bookId: string }>(items: T[] = []): T[] => items.filter((item) => item.bookId === bookId);
  return {
    bookmarks: own(manifest.bookmarks),
    notes: own(manifest.notes),
    highlights: own(manifest.highlights),
    chapters: own(manifest.chapters),
    sessions: own(manifest.sessions),
    readPages: manifest.readPages?.[bookId] ?? [],
    desk: {
      summaries: own(manifest.desk?.summaries), quotes: own(manifest.desk?.quotes),
      words: own(manifest.desk?.words), reviews: own(manifest.desk?.reviews),
    },
  };
}

export interface RestorePlan {
  /** Yedekten eklenecek kitaplar. `copy`: cihazdaki kitabın dosyası sonradan değiştiği için ayrı kitap olur. */
  add: { source: Book; copy: boolean }[];
  /** Aynı dosya cihazda zaten var. */
  existing: { source: Book; id: string }[];
}

export async function planRestore(db: SqlDb, manifest: Manifest): Promise<RestorePlan> {
  const plan: RestorePlan = { add: [], existing: [] };
  const ids = new Set((await listBooks(db)).map((b) => b.id));
  for (const source of manifest.books) {
    const same = await findByHash(db, source.contentHash);
    if (same) plan.existing.push({ source, id: same.id });
    else plan.add.push({ source, copy: ids.has(source.id) });
  }
  return plan;
}

/** Geri yüklemenin dosya işlemleri; yollar belge klasörüne görelidir. */
export interface RestoreFiles {
  write(path: string, fill: (to: Writer) => Promise<void>): Promise<void>;
  hash(path: string): Promise<string>;
  move(from: string, to: string): Promise<void>;
  remove(path: string): void;
}

export interface RestoreResult {
  added: number;
  existing: number;
  /** Yedekte bozuk veya eksik olduğu için eklenmeyen kitaplar. */
  damaged: string[];
}

const isMd5 = (text: string) => /^[0-9a-f]{32}$/i.test(text);

/**
 * Yedeği mevcut kitaplığa ekler; hiçbir şeyi silmez veya üzerine yazmaz. Dosyalar önce geçici adla yazılıp
 * özetleri denetlenir, kayıtlar tek işlemde eklenir. Hata olursa eklenen dosyalar geri alınır.
 */
export async function restoreInto(
  db: SqlDb,
  from: Reader & { skip(size: number): void },
  files: RestoreFiles,
  manifest: Manifest,
  plan: RestorePlan,
  mergeExisting: boolean,
  onProgress: (done: number) => void = () => {},
): Promise<RestoreResult> {
  const books = new Map<string, Book>();
  const target = new Map<string, string>();
  const expected = new Map<string, string>();
  for (const { source, copy } of plan.add) {
    const id = copy ? createId() : source.id;
    const book = { ...source, id, filePath: `books/${id}.pdf`, coverUri: source.coverUri && `covers/${id}.jpg` };
    if (copy) book.title = `${source.title} (yedekteki sürüm)`;
    books.set(source.id, book);
    target.set(source.filePath, book.filePath);
    // Özeti olmayan eski yedeklerde kitap, kendi kaydındaki özetle denetlenir.
    if (isMd5(source.contentHash)) expected.set(source.filePath, source.contentHash);
    if (source.coverUri) target.set(source.coverUri, book.coverUri!);
  }

  const total = manifest.files.reduce((sum, file) => sum + file.size, 0) || 1;
  const created: string[] = [];
  const temporary: string[] = [];
  const good = new Set<string>();
  let done = 0;
  try {
    let truncated = false;
    for (const file of manifest.files) {
      const path = target.get(file.path);
      if (truncated) break;
      if (!path) from.skip(file.size);
      else {
        const temp = path.replace('/', '/.tmp-');
        temporary.push(temp);
        try {
          await files.write(temp, (to) => copyBytes(from, to, file.size, (n) => onProgress((done + n) / total)));
        } catch (error) {
          if (!(error instanceof RangeError)) throw error;
          truncated = true;
        }
        const hash = file.hash ?? expected.get(file.path);
        if (!truncated && (!hash || (await files.hash(temp)).toLowerCase() === hash.toLowerCase())) {
          files.remove(path);
          await files.move(temp, path);
          created.push(path);
          good.add(file.path);
        } else files.remove(temp);
      }
      done += file.size;
      onProgress(done / total);
    }

    // Kitabı eklenmeyecek kapaklar kalmasın.
    for (const { source } of plan.add) {
      if (source.coverUri && good.has(source.coverUri) && !good.has(source.filePath)) files.remove(target.get(source.coverUri)!);
    }
    const damaged: string[] = [];
    let added = 0;
    await transaction(db, async () => {
      await restoreShared(db, manifest);
      for (const { source, copy } of plan.add) {
        const book = books.get(source.id)!;
        if (!good.has(source.filePath)) {
          damaged.push(source.title);
          continue;
        }
        // Kapağı bozuk kitabın kapağı yeniden üretilir.
        const cover = !!source.coverUri && good.has(source.coverUri);
        await insertBook(db, { ...book, coverUri: cover ? book.coverUri : null, pageCount: cover ? book.pageCount : null });
        const records = recordsOf(manifest, source.id);
        await insertRecords(db, book.id, copy ? withFreshIds(records) : records, manifest.createdAt);
        added++;
      }
      if (mergeExisting) {
        for (const { source, id } of plan.existing) await insertRecords(db, id, recordsOf(manifest, source.id), manifest.createdAt);
      }
    });
    return { added, existing: plan.existing.length, damaged };
  } catch (error) {
    for (const path of [...temporary, ...created]) files.remove(path);
    throw error;
  }
}

/** Temalar ve klasörler; aynı kimlikli olan korunur. */
async function restoreShared(db: SqlDb, manifest: Manifest): Promise<void> {
  const themes = new Set((await listThemes(db)).map((t) => t.id));
  for (const theme of manifest.themes ?? []) {
    const background = parseHex(String(theme.background));
    const text = parseHex(String(theme.text));
    if (!themes.has(theme.id) && background && text) await saveTheme(db, { ...theme, background, text });
  }
  const existing = new Set((await listFolders(db)).map((f) => f.id));
  const added = manifest.folders.filter((f) => !existing.has(f.id));
  for (const f of added) await db.runAsync('INSERT INTO collections (id, name, created_at) VALUES (?,?,?)', [f.id, f.name, f.createdAt]);
  // Üst klasör bağlantıları, tüm klasörler var olduktan sonra kurulur.
  for (const f of added) if (f.parentId) await db.runAsync('UPDATE collections SET parent_id = ? WHERE id = ?', [f.parentId, f.id]);
}
