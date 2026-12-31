// PDF.js'i tek, çevrimdışı bir HTML dosyasına paketler. Motor veya pdfjs-dist değişince `npm run build:pdf`.
import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';

const require = createRequire(import.meta.url);

/**
 * PDF.js sayfaları ayıklayıp sıralayabiliyor ama döndüremiyor. Ayıklama isteğine `rotate` (sayfa sırası → derece)
 * alanı eklenir. Metin katmanı da yazının kalın olup olmadığını söylemez; ara başlıkları tanımak için `bold` eklenir. Kütüphane güncellenip bu satırlar değişirse derleme sessizce bozulmaz, hata verir.
 */
function patchWorker(source) {
  const patch = (from, to) => {
    if (source.split(from).length !== 2) throw new Error(`PDF.js yaması uymuyor: ${from}`);
    source = source.replace(from, () => to);
  };
  patch(
    'this.oldPages[newPageIndex] = new PageData(page, documentData);',
    'this.oldPages[newPageIndex] = Object.assign(new PageData(page, documentData), { rafRotate: pageInfo.rotate?.[i] ?? 0 });',
  );
  patch('pageDict.set("Rotate", rotate);', 'pageDict.set("Rotate", (rotate + this.oldPages[pageIndex].rafRotate) % 360);');
  patch('fontFamily: font.fallbackName,', 'fontFamily: font.fallbackName, bold: /bold|black|heavy/i.test(font.name),');
  return source;
}

/** Worker kaynağı metin olarak gömülür: hem ayrı iş parçacığında hem yedek olarak aynı kopya kullanılır. */
const workerPlugin = {
  name: 'pdf-worker',
  setup({ onResolve, onLoad }) {
    onResolve({ filter: /^raf:pdf-worker$/ }, () => ({ path: 'worker', namespace: 'raf' }));
    onLoad({ filter: /.*/, namespace: 'raf' }, async () => {
      const path = require.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs');
      const worker = await build({
        stdin: { contents: patchWorker(await readFile(path, 'utf8')), resolveDir: dirname(path), loader: 'js' },
        bundle: true,
        minify: true,
        format: 'iife',
        target: 'safari16',
        define: { 'import.meta.url': '"file:///worker.js"' },
        legalComments: 'inline',
        write: false,
      });
      return { contents: worker.outputFiles[0].text, loader: 'text' };
    });
  },
};

const result = await build({
  entryPoints: ['src/services/pdf/engine/index.ts'],
  bundle: true,
  minify: true,
  format: 'iife',
  platform: 'browser',
  target: 'safari16',
  loader: { '.wasm': 'binary', '.woff2': 'dataurl' },
  define: { 'import.meta.url': '"file:///engine.js"' },
  plugins: [workerPlugin],
  legalComments: 'inline',
  write: false,
});

const script = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = `<!doctype html>
<!-- PDF.js (Apache-2.0, Mozilla), JBIG2 ve OpenJPEG çözücüleri dahil. Elle düzenlemeyin. -->
<html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
</head><body><script>${script}</script></body></html>`;
await mkdir('assets/pdfjs', { recursive: true });
await writeFile('assets/pdfjs/engine.html', html);
console.log(`assets/pdfjs/engine.html: ${(html.length / 1e6).toFixed(1)} MB`);
