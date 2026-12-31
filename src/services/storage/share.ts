import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

const TYPES = {
  txt: { mimeType: 'text/plain', UTI: 'public.plain-text' },
  md: { mimeType: 'text/markdown', UTI: 'net.daringfireball.markdown' },
  json: { mimeType: 'application/json', UTI: 'public.json' },
  pdf: { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' },
} as const;
export type ShareType = keyof typeof TYPES;

const cacheFile = (name: string, type: ShareType) =>
  new File(Paths.cache, `${name.replace(/[\\/:*?"<>|\n]+/g, ' ').trim().slice(0, 60) || 'raf'}.${type}`);

/** İçeriği geçici dosyaya yazıp paylaşım sayfasını açar. */
export async function shareContent(name: string, type: ShareType, content: string | Uint8Array): Promise<void> {
  const file = cacheFile(name, type);
  file.create({ overwrite: true });
  file.write(content);
  await Sharing.shareAsync(file.uri, { ...TYPES[type], dialogTitle: name });
}

/** PDF'i kitabın adıyla paylaşır; asıl dosyaya dokunulmaz. */
export async function sharePdf(name: string, uri: string): Promise<void> {
  const file = cacheFile(name, 'pdf');
  if (file.uri !== uri) await new File(uri).copy(file, { overwrite: true });
  await Sharing.shareAsync(file.uri, { ...TYPES.pdf, dialogTitle: name });
  if (file.uri !== uri && file.exists) {
    try {
      file.delete();
    } catch {
      // Önbelleği sistem de temizler.
    }
  }
}
