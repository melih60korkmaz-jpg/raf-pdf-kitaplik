/**
 * Sayfanın küçük bir kopyasından zemin rengini ve korunacak görselleri bulur.
 * Metin sayfası, taranmış sayfa ve bütünüyle resim olan sayfa farklı işlenir.
 */
import { luma, type Rgb } from './readingTheme.ts';

/** Sol üst, sol alt ve sağ üst köşe; sayfaya göre 0–1. */
export type Quad = [number, number, number, number, number, number];

export interface PageAnalysis {
  kind: 'text' | 'scan' | 'picture';
  /** Sayfanın kendi zemini koyu, yazısı açık. */
  dark: boolean;
  /** Bu iki renk arası mürekkep–kâğıt aralığıdır. */
  low: Rgb;
  high: Rgb;
  /** Özgün renkleriyle kalacak görseller. */
  keep: Quad[];
}

/** Çözümleme için sayfanın küçültüleceği genişlik. */
export const SAMPLE_WIDTH = 300;
const TILE = 10;
const BLACK: Rgb = [0, 0, 0];
const WHITE: Rgb = [1, 1, 1];

const chroma = (c: Rgb) => Math.max(...c) - Math.min(...c);
const rectQuad = (x0: number, y0: number, x1: number, y1: number): Quad => [x0, y0, x0, y1, x1, y0];

export function analyzePage(data: Uint8ClampedArray, width: number, height: number, images: Quad[]): PageAnalysis {
  const at = (i: number): Rgb => [data[i * 4] / 255, data[i * 4 + 1] / 255, data[i * 4 + 2] / 255];
  const total = width * height;

  // Hangi pikseller bir görselin içinde?
  const covered = new Uint8Array(total);
  const inside = images.map((quad) => {
    const [ax, ay, bx, by, cx, cy] = quad.map((v, i) => v * (i % 2 ? height : width));
    const ux = cx - ax, uy = cy - ay, vx = bx - ax, vy = by - ay;
    const det = ux * vy - uy * vx;
    const xs = [ax, bx, cx, bx + ux], ys = [ay, by, cy, by + uy];
    const pixels: number[] = [];
    if (Math.abs(det) < 1) return pixels;
    for (let y = Math.max(0, Math.floor(Math.min(...ys))); y < Math.min(height, Math.max(...ys)); y++) {
      for (let x = Math.max(0, Math.floor(Math.min(...xs))); x < Math.min(width, Math.max(...xs)); x++) {
        const px = x + 0.5 - ax, py = y + 0.5 - ay;
        const s = (px * vy - py * vx) / det, t = (py * ux - px * uy) / det;
        if (s < 0 || s > 1 || t < 0 || t > 1) continue;
        pixels.push(y * width + x);
        covered[y * width + x] = 1;
      }
    }
    return pixels;
  });
  const imageArea = covered.reduce((sum, v) => sum + v, 0) / total;
  const scanned = imageArea > 0.6;

  const base = background(at, total, scanned ? null : covered);
  if (!scanned) {
    const page: PageAnalysis = { kind: 'text', dark: false, low: BLACK, high: WHITE, keep: [] };
    if (base && base.share > 0.3) {
      if (luma(base.color) > 0.6) page.high = base.color;
      else if (luma(base.color) < 0.4) Object.assign(page, { dark: true, low: base.color });
    }
    page.keep = images.filter((_, i) => isPhoto(at, inside[i], page.dark ? page.low : page.high));
    return page;
  }

  // Kâğıda benzeyen açık bir zemin yoksa sayfa bütünüyle resimdir.
  let colorful = 0;
  for (let i = 0; i < total; i++) if (chroma(at(i)) > (base ? chroma(base.color) : 0) + 0.18) colorful++;
  if (!base || base.share < 0.25 || luma(base.color) < 0.6 || colorful > total * 0.55) {
    return { kind: 'picture', dark: false, low: BLACK, high: WHITE, keep: images };
  }
  const keep = photosInScan(at, width, height, base.color);
  // Soluk mürekkep siyaha, lekeli kâğıt düz zemine çekilir; küçük kopyada yazı grileştiği için pay bırakılır.
  const levels = new Uint32Array(256);
  const level = (i: number) => Math.round(luma(at(i)) * 255);
  for (let i = 0; i < total; i++) levels[level(i)]++;
  let cut = 0;
  let count = 0;
  while (cut < 255 && (count += levels[cut]) < total * 0.004) cut++;
  const sum: Rgb = [0, 0, 0];
  for (let i = 0; i < total; i++) if (level(i) <= cut) at(i).forEach((v, k) => (sum[k] += v));
  const low = sum.map((v) => Math.min(0.28, (v / count) * 0.7)) as Rgb;
  return { kind: 'scan', dark: false, low, high: base.color.map((v) => v * 0.93) as Rgb, keep };
}

/** En yaygın soluk renk ve sayfadaki payı. */
function background(at: (i: number) => Rgb, total: number, skip: Uint8Array | null): { color: Rgb; share: number } | null {
  const cells = new Map<number, { n: number; sum: Rgb }>();
  let seen = 0;
  for (let i = 0; i < total; i++) {
    if (skip?.[i]) continue;
    seen++;
    const c = at(i);
    if (chroma(c) > 0.28) continue;
    const key = c.reduce((k, v) => k * 16 + Math.min(15, Math.floor(v * 16)), 0);
    const cell = cells.get(key) ?? { n: 0, sum: [0, 0, 0] as Rgb };
    cell.n++;
    for (let k = 0; k < 3; k++) cell.sum[k] += c[k];
    cells.set(key, cell);
  }
  let top: { n: number; sum: Rgb } | null = null;
  for (const cell of cells.values()) if (!top || cell.n > top.n) top = cell;
  if (!top || !seen) return null;
  const color = top.sum.map((v) => v / top.n) as Rgb;
  let near = 0;
  for (let i = 0; i < total; i++) if (!skip?.[i] && close(at(i), color, 0.12)) near++;
  return { color, share: near / seen };
}

const close = (a: Rgb, b: Rgb, limit: number) => a.every((v, k) => Math.abs(v - b[k]) < limit);

/** Fotoğraf çok sayıda ara ton içerir; beyaz zeminli şema, tablo veya yazı görseli içermez. */
function isPhoto(at: (i: number) => Rgb, pixels: number[], paper: Rgb): boolean {
  if (pixels.length < 12) return true;
  const tones = new Map<number, number>();
  let blank = 0;
  for (const i of pixels) {
    const c = at(i);
    if (close(c, paper, 0.08) || close(c, WHITE, 0.08)) {
      blank++;
      continue;
    }
    const key = c.reduce((k, v) => k * 12 + Math.min(11, Math.floor(v * 12)), 0);
    tones.set(key, (tones.get(key) ?? 0) + 1);
  }
  if (blank / pixels.length < 0.35) return true;
  return [...tones.values()].filter((n) => n >= 3).length > 45;
}

/** Taramada kâğıt görünmeyen büyük dikdörtgen bölgeler fotoğraftır; yazı satırlarının arasında hep kâğıt vardır. */
function photosInScan(at: (i: number) => Rgb, width: number, height: number, paper: Rgb): Quad[] {
  const columns = Math.floor(width / TILE);
  const rows = Math.floor(height / TILE);
  const limit = luma(paper) - 0.12;
  const isPaper = (x: number, y: number) => {
    const c = at(y * width + x);
    return luma(c) > limit && chroma(c) < chroma(paper) + 0.12;
  };
  const solid = new Uint8Array(columns * rows);
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      let blank = 0;
      for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) if (isPaper(column * TILE + x, row * TILE + y)) blank++;
      solid[row * columns + column] = blank < TILE * TILE * 0.15 ? 1 : 0;
    }
  }
  const found: Quad[] = [];
  for (let start = 0; start < solid.length; start++) {
    if (solid[start] !== 1) continue;
    const stack = [start];
    solid[start] = 2;
    let size = 0, x0 = columns, y0 = rows, x1 = 0, y1 = 0;
    while (stack.length) {
      const tile = stack.pop()!;
      const x = tile % columns, y = Math.floor(tile / columns);
      size++;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        if (nx < 0 || ny < 0 || nx >= columns || ny >= rows || solid[ny * columns + nx] !== 1) continue;
        solid[ny * columns + nx] = 2;
        stack.push(ny * columns + nx);
      }
    }
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    if (size < solid.length * 0.02 || size < w * h * 0.6 || Math.min(w, h) < 4) continue;
    // Karoların kaçırdığı kenar şeridi piksel piksel eklenir.
    let left = x0 * TILE, top = y0 * TILE, right = (x1 + 1) * TILE, bottom = (y1 + 1) * TILE;
    const busyColumn = (x: number) => {
      let blank = 0;
      for (let y = top; y < bottom; y++) if (isPaper(x, y)) blank++;
      return blank < (bottom - top) * 0.5;
    };
    const busyRow = (y: number) => {
      let blank = 0;
      for (let x = left; x < right; x++) if (isPaper(x, y)) blank++;
      return blank < (right - left) * 0.5;
    };
    for (let i = 0; i <= TILE && left > 0 && busyColumn(left - 1); i++) left--;
    for (let i = 0; i <= TILE && right < width && busyColumn(right); i++) right++;
    for (let i = 0; i <= TILE && top > 0 && busyRow(top - 1); i++) top--;
    for (let i = 0; i <= TILE && bottom < height && busyRow(bottom); i++) bottom++;
    found.push(rectQuad(left / width, top / height, right / width, bottom / height));
  }
  return found;
}
