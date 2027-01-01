import { Directory, File, Paths } from 'expo-file-system';

/** Sunucudan gelen sesle yaklaşık 7 saat, telefonda üretilenle yaklaşık 35 dakika. */
const LIMIT = 200 * 1024 * 1024;
const directory = () => new Directory(Paths.cache, 'voice');
const files = () => (directory().exists ? directory().list().filter((entry) => entry instanceof File) : []);

export function cachedVoice(name: string): string | null {
  const file = new File(directory(), name);
  return file.exists && file.size > 0 ? file.uri : null;
}

export async function storeVoice(name: string, data: Uint8Array): Promise<string> {
  directory().create({ intermediates: true, idempotent: true });
  const file = new File(directory(), name);
  await file.write(data);
  trim(file.name);
  return file.uri;
}

export const voiceCacheSize = () => files().reduce((sum, file) => sum + file.size, 0);

export function clearVoiceCache(): void {
  if (directory().exists) directory().delete();
}

/** Sınır aşılınca en eski sesler silinir; yeni yazılan kalır. */
function trim(keep: string) {
  const all = files();
  let total = all.reduce((sum, file) => sum + file.size, 0);
  if (total <= LIMIT) return;
  for (const file of all.sort((a, b) => (a.modificationTime ?? 0) - (b.modificationTime ?? 0))) {
    if (total <= LIMIT * 0.8) return;
    if (file.name === keep) continue;
    total -= file.size;
    file.delete();
  }
}
