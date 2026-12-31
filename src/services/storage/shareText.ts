import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/** Metni geçici bir .txt dosyasına yazıp paylaşım sayfasını açar. */
export async function shareText(name: string, text: string): Promise<void> {
  const safe = name.replace(/[\\/:*?"<>|\n]+/g, ' ').trim().slice(0, 60) || 'raf';
  const file = new File(Paths.cache, `${safe}.txt`);
  file.create({ overwrite: true });
  file.write(text);
  await Sharing.shareAsync(file.uri, { mimeType: 'text/plain', UTI: 'public.plain-text', dialogTitle: name });
}
