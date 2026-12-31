import { deleteBook, replaceFile, updateBook } from '../../database/repositories/bookRepository.ts';
import { addChapter } from '../../database/repositories/chapterRepository.ts';
import {
  clearPagedRecords, collectRecords, insertRecords, remapRecords, withFreshIds, type PageChange,
} from '../../database/repositories/recordsRepository.ts';
import { transaction } from '../../database/transaction.ts';
import type { SqlDb } from '../../database/types.ts';
import type { Book } from '../../types/models.ts';
import { importPdf, type BookFiles } from '../file-import/importPdf.ts';

/** Çıktıda sayfası bulunan kitap ve sayfalarının yeni yeri. */
export interface OutputSource {
  book: Book;
  change: PageChange;
}

const markChapters = (db: SqlDb, id: string) => db.runAsync('UPDATE books SET chapters_imported = 1 WHERE id = ?', [id]);

/** Özet ve değerlendirme gibi kitabın tamamına ait kayıtlar ilk kaynaktan gelir. */
async function addRecords(db: SqlDb, bookId: string, sources: OutputSource[], merged: boolean): Promise<void> {
  let chapters = 0;
  for (const { book, change } of sources) {
    const records = withFreshIds(remapRecords(await collectRecords(db, book.id), change, false));
    await insertRecords(db, bookId, { ...records, readPages: [] }, Date.now());
    chapters += records.chapters.length;
    if (merged && !records.chapters.length) {
      await addChapter(db, bookId, book.title, Math.min(...change.pages.values()), 0);
      chapters++;
    }
  }
  // Bölümler aktarıldı; PDF'in içindekiler listesinden ikinci kez alınmasın.
  if (chapters) await markChapters(db, bookId);
}

/** Üretilen PDF'i yeni kitap olarak ekler. Kayıtlar aktarılamazsa kitap da eklenmez. */
export async function addOutput(
  db: SqlDb,
  files: BookFiles,
  uri: string,
  fields: { title: string; author: string; folderId: string | null },
  sources: OutputSource[],
  withRecords: boolean,
): Promise<Book> {
  const result = await importPdf(db, files, { uri, name: 'cikti.pdf' }, undefined, fields.folderId);
  if (result.status === 'duplicate') throw new Error(`Aynı içerik kitaplıkta zaten var: ${result.existingTitle}`);
  if (result.status !== 'added') throw new Error(result.status === 'failed' ? result.message : 'Üretilen dosya geçerli bir PDF değil');
  const { book } = result;
  try {
    await transaction(db, async () => {
      await updateBook(db, book.id, { title: fields.title, author: fields.author });
      if (withRecords) await addRecords(db, book.id, sources, sources.length > 1);
    });
    return book;
  } catch (error) {
    await deleteBook(db, book.id);
    files.remove(book.filePath);
    throw error;
  }
}

/**
 * Kitabın dosyasını üretilen PDF ile değiştirir. Yeni dosya yerine konup kayıtlar tek işlemde güncellendikten
 * sonra eski dosya silinir; arada kapanırsa kitap eski hâliyle kalır.
 */
export async function replaceOutput(db: SqlDb, files: BookFiles, uri: string, sources: OutputSource[], pageCount: number): Promise<void> {
  const [{ book, change }, ...others] = sources;
  const path = `books/${book.id}-${Date.now().toString(36)}.pdf`;
  let done = false;
  try {
    await files.copyIn(uri, path);
    const hash = await files.hash(path);
    await transaction(db, async () => {
      const records = remapRecords(await collectRecords(db, book.id), change, true);
      await clearPagedRecords(db, book.id);
      await insertRecords(db, book.id, records, Date.now());
      if (others.length) {
        if (!records.chapters.length) await addChapter(db, book.id, book.title, Math.min(...change.pages.values()), 0);
        await addRecords(db, book.id, others, true);
      }
      const kept = [...change.pages.keys()];
      const last = kept.reduce((best, p) => (Math.abs(p - book.lastReadPage) < Math.abs(best - book.lastReadPage) ? p : best), kept[0]);
      const page = change.pages.get(last)!;
      await replaceFile(db, book.id, { path, size: files.size(path), hash, page, progress: book.lastOpenedAt ? page / pageCount : 0 });
    });
    done = true;
  } finally {
    if (!done) files.remove(path);
  }
  files.remove(book.filePath);
  if (book.coverUri) files.remove(book.coverUri);
}
