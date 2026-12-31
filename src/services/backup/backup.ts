import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, FileMode, Paths, type FileHandle } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import type { SqlDb } from '../../database/types';
import { formatBytes } from '../../utils/format';
import { copyBytes, readHeader, writeHeader, type Manifest, type Reader, type Writer } from './backupFormat';
import { collectManifest, planRestore, restoreInto, type RestoreFiles, type RestorePlan, type RestoreResult } from './restoreData';

type OnProgress = (done: number) => void;

const reader = (handle: FileHandle): Reader => ({ read: (length) => handle.readBytes(length) });
const writer = (handle: FileHandle): Writer => ({ write: (bytes) => handle.writeBytes(bytes) });
const documentFile = (path: string) => new File(Paths.document, path);
const remove = (file: File) => {
  if (file.exists) file.delete();
};

function requireSpace(bytes: number) {
  const free = Paths.availableDiskSpace;
  if (free < bytes) throw new Error(`Yeterli boş alan yok: ${formatBytes(bytes)} gerekiyor, ${formatBytes(free)} boş.`);
}

/** Yedeği geçici klasöre yazar ve paylaşım sayfasını açar (Dosyalar, iCloud Drive vb.). */
export async function createBackup(db: SqlDb, onProgress: OnProgress): Promise<{ books: number; missing: string[] }> {
  const { manifest, missing } = await collectManifest(
    db,
    async (path) => {
      const file = documentFile(path);
      return file.exists ? { size: file.size, hash: await file.digest('MD5') } : null;
    },
    (done) => onProgress(done * 0.3),
  );
  if (!manifest.books.length) throw new Error('Yedeklenecek kitap dosyası bulunamadı.');
  // Önceki yedeklerin geçici kopyaları yer kaplamasın.
  for (const entry of Paths.cache.list()) if (entry instanceof File && entry.name.endsWith('.rafyedek')) entry.delete();
  const total = manifest.files.reduce((sum, file) => sum + file.size, 0);
  requireSpace(total * 1.02);
  const target = new File(Paths.cache, `raf-yedek-${new Date().toISOString().slice(0, 10)}.rafyedek`);
  target.create({ overwrite: true });
  const out = target.open(FileMode.WriteOnly);
  try {
    await writeHeader(writer(out), manifest);
    let done = 0;
    for (const { path, size } of manifest.files) {
      const source = documentFile(path).open(FileMode.ReadOnly);
      try {
        await copyBytes(reader(source), writer(out), size, (n) => onProgress(0.3 + (0.7 * (done + n)) / total));
      } finally {
        source.close();
      }
      done += size;
    }
  } catch (error) {
    out.close();
    remove(target);
    throw error;
  }
  out.close();
  await Sharing.shareAsync(target.uri, { mimeType: 'application/octet-stream', dialogTitle: 'Okuraf yedeğini kaydet' });
  return { books: manifest.books.length, missing };
}

export interface OpenedBackup {
  manifest: Manifest;
  plan: RestorePlan;
  /** Bir kez çağrılır; `mergeExisting` cihazda zaten olan kitapların eksik kayıtlarını da ekler. */
  restore(mergeExisting: boolean, onProgress: OnProgress): Promise<RestoreResult>;
  close(): void;
}

const restoreFiles: RestoreFiles = {
  async write(path, fill) {
    const file = documentFile(path);
    file.create({ overwrite: true });
    const out = file.open(FileMode.WriteOnly);
    try {
      await fill(writer(out));
    } finally {
      out.close();
    }
  },
  hash: (path) => documentFile(path).digest('MD5'),
  move: (from, to) => documentFile(from).move(documentFile(to)),
  remove: (path) => remove(documentFile(path)),
};

/** Kullanıcının seçtiği yedeği açıp neyin ekleneceğini çıkarır; henüz hiçbir şey yazmaz. Vazgeçilirse null. */
export async function openBackup(db: SqlDb): Promise<OpenedBackup | null> {
  const selection = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
  if (selection.canceled) return null;
  const source = new File(selection.assets[0].uri);
  const input = source.open(FileMode.ReadOnly);
  const close = () => {
    input.close();
    try {
      source.delete();
    } catch {
      // Önbelleği sistem de temizler.
    }
  };
  try {
    const manifest = await readHeader(reader(input));
    const plan = await planRestore(db, manifest);
    return {
      manifest,
      plan,
      close,
      async restore(mergeExisting, onProgress) {
        const sizes = new Map(manifest.files.map((f) => [f.path, f.size]));
        requireSpace(plan.add.reduce((sum, { source: b }) => sum + (sizes.get(b.filePath) ?? 0) + (sizes.get(b.coverUri ?? '') ?? 0), 0) * 1.02);
        for (const name of ['books', 'covers']) new Directory(Paths.document, name).create({ intermediates: true, idempotent: true });
        const from = { ...reader(input), skip: (size: number) => void (input.offset = input.offset! + size) };
        return restoreInto(db, from, restoreFiles, manifest, plan, mergeExisting, onProgress);
      },
    };
  } catch (error) {
    close();
    throw error;
  }
}
