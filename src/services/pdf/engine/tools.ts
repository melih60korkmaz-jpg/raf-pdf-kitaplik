// PDF araçları: küçük resim, sayfa ayıklama, sıralama, döndürme ve birleştirme. Kaynak dosyalara yazılmaz.
import type { OutputPage } from '../protocol.ts';
import { onRangeData, openDocument, pdfjs, post } from './document.ts';

const THUMB_WIDTH = 180;
const CHUNK = 768 * 1024;

type Pdf = Awaited<ReturnType<typeof openDocument>>;
const documents: Promise<Pdf>[] = [];

export function toolOpen(source: number, length: number) {
  documents[source] = openDocument(length, undefined, source);
  documents[source].then(
    (pdf) => post({ type: 'tool-opened', source, pageCount: pdf.numPages }),
    (error) => post({ type: 'tool-error', source, message: error?.name === 'PasswordException' ? 'password' : 'open' }),
  );
}

let wanted: [number, number][] = [];
let drawing = false;

/** Yalnızca ekranda görünen sayfalar istenir; yeni istek eskisinin yerine geçer. */
export async function toolThumbs(pages: [number, number][]) {
  wanted = pages;
  if (drawing) return;
  drawing = true;
  for (let next = wanted.shift(); next; next = wanted.shift()) {
    const [source, number] = next;
    try {
      const page = await (await documents[source]).getPage(number);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: THUMB_WIDTH / Math.max(base.width, base.height) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      await page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport, background: '#ffffff' }).promise;
      page.cleanup();
      post({ type: 'tool-thumb', source, page: number, image: canvas.toDataURL('image/jpeg', 0.75), ratio: canvas.width / canvas.height });
      canvas.width = canvas.height = 0;
    } catch {
      // Çizilemeyen sayfa boş kutu olarak kalır; yine de taşınabilir.
      post({ type: 'tool-thumb', source, page: number, image: '', ratio: 0.7 });
    }
  }
  drawing = false;
}

let output: Uint8Array | null = null;

/** Sayfaları verilen sırayla yeni bir PDF'e yazar; sonuç açılıp sayfa sayısı doğrulandıktan sonra gönderilir. */
export async function toolBuild(pages: OutputPage[]) {
  try {
    wanted = [];
    let loaded = 0;
    onRangeData((bytes) => post({ type: 'tool-progress', loaded: (loaded += bytes) }));
    const used = [...new Set(pages.map((p) => p.source))];
    const main = await documents[used[0]];
    const infos = [];
    for (const source of used) {
      const own = pages.map((page, index) => ({ ...page, index })).filter((p) => p.source === source).sort((a, b) => a.page - b.page);
      infos.push({
        document: source === used[0] ? null : await (await documents[source]).getData(),
        includePages: own.map((p) => p.page - 1),
        pageIndices: own.map((p) => p.index),
        // scripts/build-pdf-engine.mjs içindeki yamayla desteklenir.
        rotate: Object.fromEntries(own.filter((p) => p.rotate).map((p) => [p.page - 1, p.rotate])),
      });
    }
    output = await main.extractPages(infos);
    onRangeData(null);
    if (!output) throw new Error('empty');
    await verify(output, pages.length);
    post({ type: 'tool-output', size: output.length });
  } catch {
    output = null;
    onRangeData(null);
    post({ type: 'tool-error', source: -1, message: 'build' });
  }
}

async function verify(bytes: Uint8Array, count: number) {
  const transport = new pdfjs.PDFDataRangeTransport(bytes.length, null);
  transport.requestDataRange = (begin: number, end: number) => void setTimeout(() => transport.onDataRange(begin, bytes.slice(begin, end)));
  const task = pdfjs.getDocument({ range: transport, disableAutoFetch: true, disableStream: true } as any);
  try {
    const pdf = await task.promise;
    if (pdf.numPages !== count) throw new Error('page count');
    await pdf.getPage(count);
  } finally {
    await task.destroy();
  }
}

/** Çıktının bir parçası; React Native yazdıkça sıradakini ister. */
export function toolRead(begin: number) {
  if (!output) return;
  const part = output.subarray(begin, begin + CHUNK);
  let binary = '';
  for (let i = 0; i < part.length; i += 0x8000) binary += String.fromCharCode.apply(null, part.subarray(i, i + 0x8000) as unknown as number[]);
  const end = begin + part.length;
  post({ type: 'tool-chunk', begin, end, data: btoa(binary) });
  if (end >= output.length) output = null;
}
