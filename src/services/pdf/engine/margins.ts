/** Kitabın yazı sütunu: yan boşlukları kırpıp yazıyı ekrana sığdırmak için. Oranlar sayfa genişliğine göredir (0–1). */
import { free } from './pageView.ts';

export interface Column {
  /** Sütunun genişliği; bütün kitapta ortaktır ki yazı sayfadan sayfaya büyüyüp küçülmesin. */
  span: number;
  /** Tek ve çift sayfalarda sütunun ortası; ciltli kitaplarda farklıdır. */
  odd: number;
  even: number;
}

type Range = [left: number, right: number];

const pick = (values: number[], at: number) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * at))];

/** Metin katmanındaki satırların kapladığı yatay aralık. */
export async function textRange(sheet: any): Promise<Range | null> {
  const { items } = await sheet.getTextContent();
  const viewport = sheet.getViewport({ scale: 1 });
  let left = Infinity;
  let right = -Infinity;
  let letters = 0;
  for (const item of items) {
    // Taramadaki lekeler tek tük işaret olarak okunur; sütunu genişletmesin.
    if (!('str' in item) || item.str.trim().length < 3) continue;
    const [a, b, , , e, f] = item.transform;
    if (Math.abs(b) > Math.abs(a) * 0.35) continue;
    const [x] = viewport.convertToViewportPoint(e, f);
    left = Math.min(left, x);
    right = Math.max(right, x + item.width);
    letters += item.str.length;
  }
  if (letters < 200) return null;
  return [Math.max(0, left / viewport.width), Math.min(1, right / viewport.width)];
}

/** Metin katmanı olmayan sayfada yazının kapladığı yatay aralık, küçük bir çizimden ölçülür. */
async function inkRange(sheet: any): Promise<Range | null> {
  const size = sheet.getViewport({ scale: 1 });
  const viewport = sheet.getViewport({ scale: 300 / size.width });
  const canvas = document.createElement('canvas');
  canvas.width = 300;
  canvas.height = Math.round(viewport.height);
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  await sheet.render({ canvas, canvasContext: context, viewport, background: '#ffffff' }).promise;
  const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
  free(canvas);
  sheet.cleanup();
  const luma = (x: number, y: number) => data[(y * width + x) * 4 + 1];
  const from = Math.round(height * 0.12);
  const to = Math.round(height * 0.88);
  const inked: boolean[] = [];
  for (let x = 0; x < width; x++) {
    // Sütunun kendi kâğıt tonuna göre koyu olan noktalar; cilt gölgesi yazı sayılmaz.
    const column = Array.from({ length: to - from }, (_, i) => luma(x, from + i));
    const paper = pick(column, 0.8);
    inked.push(column.filter((v) => v < paper - 45).length > column.length * 0.06);
  }
  const edge = Math.round(width * 0.03);
  const solid = (x: number, step: 1 | -1) => [0, 1, 2, 3, 4, 5].filter((i) => inked[x + i * step]).length >= 5;
  let left = edge;
  while (left < width / 2 && !solid(left, 1)) left++;
  let right = width - 1 - edge;
  while (right > width / 2 && !solid(right, -1)) right--;
  return right - left > width * 0.4 ? [left / width, (right + 1) / width] : null;
}

/** Kitabın geneline yayılmış birkaç sayfadan sütunu bulur; ölçülemezse sayfa bütün genişliğiyle gösterilir. */
export async function measureColumn(pdf: any, hasText: boolean): Promise<Column> {
  const total = pdf.numPages;
  const samples = hasText ? 12 : 6;
  const pages = new Set(Array.from({ length: samples }, (_, i) => Math.min(total, 1 + Math.floor(((i + 0.5) * total) / samples) + (i % 2))));
  const found: { page: number; range: Range }[] = [];
  for (const page of pages) {
    const sheet = await pdf.getPage(page);
    const range = hasText ? await textRange(sheet) : await inkRange(sheet);
    if (range) found.push({ page, range });
  }
  if (!found.length) return { span: 1, odd: 0.5, even: 0.5 };
  // En geniş ölçümler belirler: kısa satırlı sayfa yazıyı ekrandan taşıracak kadar büyütmesin.
  const span = Math.max(0.5, pick(found.map(({ range: [l, r] }) => r - l), 0.8));
  const centre = (parity: number) => {
    const wide = found.filter(({ range: [l, r] }) => r - l > span * 0.85);
    const own = wide.filter(({ page }) => page % 2 === parity);
    return pick((own.length ? own : wide.length ? wide : found).map(({ range: [l, r] }) => (l + r) / 2), 0.5);
  };
  return { span, odd: centre(1), even: centre(0) };
}
