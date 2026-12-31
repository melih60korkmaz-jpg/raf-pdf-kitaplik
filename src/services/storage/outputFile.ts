import { File, FileMode, Paths } from 'expo-file-system';

/** PDF motorunun parça parça gönderdiği çıktının yazıldığı geçici dosya. */
export function createOutputFile() {
  const file = new File(Paths.cache, `raf-cikti-${Date.now().toString(36)}.pdf`);
  file.create({ overwrite: true });
  const handle = file.open(FileMode.WriteOnly);
  let open = true;
  const close = () => {
    if (open) handle.close();
    open = false;
  };
  return {
    uri: file.uri,
    async write(base64: string) {
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      await handle.writeBytes(bytes);
    },
    close,
    remove() {
      close();
      if (file.exists) file.delete();
    },
  };
}
export type OutputFile = ReturnType<typeof createOutputFile>;
