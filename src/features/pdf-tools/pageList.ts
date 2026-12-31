import type { PageChange } from '../../database/repositories/recordsRepository.ts';
import type { Chapter } from '../../types/models.ts';
import type { OutputPage } from '../../services/pdf/protocol.ts';

/** Düzenlenen PDF'teki bir sayfa; asıl dosyanın hangi sayfası olduğunu ve eklenen dönüşü tutar. */
export interface PageItem extends OutputPage {
  key: string;
}

export const pagesOf = (source: number, count: number): PageItem[] =>
  Array.from({ length: count }, (_, i) => ({ key: `${source}:${i + 1}`, source, page: i + 1, rotate: 0 }));

export const rotatePages = (items: PageItem[], keys: ReadonlySet<string>): PageItem[] =>
  items.map((item) => (keys.has(item.key) ? { ...item, rotate: ((item.rotate + 90) % 360) as PageItem['rotate'] } : item));

/** Seçili sayfaları sıraları bozulmadan `position`. sıradan başlayacak biçimde taşır (1 tabanlı). */
export function movePages(items: PageItem[], keys: ReadonlySet<string>, position: number): PageItem[] {
  const moved = items.filter((item) => keys.has(item.key));
  const rest = items.filter((item) => !keys.has(item.key));
  const at = Math.min(Math.max(position - 1, 0), rest.length);
  return [...rest.slice(0, at), ...moved, ...rest.slice(at)];
}

/** "1-5, 8, 12-" → sıra numaraları; hatalı yazımda veya sınır dışında null. */
export function parseRanges(text: string, count: number): number[] | null {
  const result = new Set<number>();
  for (const part of text.split(',')) {
    const match = part.trim().match(/^(\d+)(?:\s*[-–]\s*(\d*))?$/);
    if (!match) return null;
    const from = Number(match[1]);
    const to = match[2] === undefined ? from : match[2] === '' ? count : Number(match[2]);
    if (from < 1 || to > count || from > to) return null;
    for (let i = from; i <= to; i++) result.add(i);
  }
  return [...result].sort((a, b) => a - b);
}

export interface Part {
  name: string;
  items: PageItem[];
}

export const splitEvery = (items: PageItem[], size: number): Part[] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) => ({ name: `${i + 1}. kısım`, items: items.slice(i * size, (i + 1) * size) }));

/** Her seçili sayfa yeni bir kısım başlatır. */
export function splitAt(items: PageItem[], keys: ReadonlySet<string>): Part[] {
  const parts: PageItem[][] = [];
  for (const item of items) {
    if (!parts.length || keys.has(item.key)) parts.push([]);
    parts[parts.length - 1].push(item);
  }
  return parts.map((own, i) => ({ name: `${i + 1}. kısım`, items: own }));
}

/** Ana bölümlere göre böler; ilk bölümden önceki sayfalar ayrı kısım olur. */
export function splitByChapters(items: PageItem[], chapters: Chapter[]): Part[] {
  const starts = new Map<string, string>();
  for (const chapter of chapters) if (chapter.depth === 0 && !starts.has(`0:${chapter.startPage}`)) starts.set(`0:${chapter.startPage}`, chapter.title);
  return splitAt(items, new Set(starts.keys())).map((part) => ({ ...part, name: starts.get(part.items[0].key) ?? 'Başlangıç' }));
}

/** Bir kaynağın sayfalarının sonuçtaki yeri ve dönüşü. */
export const changeOf = (items: PageItem[], source: number): PageChange => ({
  pages: new Map(items.flatMap((item, i) => (item.source === source ? [[item.page, i + 1] as const] : []))),
  turns: new Map(items.filter((item) => item.source === source && item.rotate).map((item) => [item.page, item.rotate] as const)),
});

/**
 * Motorun belleğe alacağı yaklaşık bayt: ilk kaynağın yalnızca kullanılan sayfaları okunur,
 * birleştirilen öteki dosyaların tamamı gerekir.
 */
export function estimateBytes(items: PageItem[], sources: { size: number; pageCount: number }[]): number {
  const first = items[0]?.source;
  return [...new Set(items.map((item) => item.source))].reduce((sum, index) => {
    const { size, pageCount } = sources[index];
    const share = index === first ? items.filter((item) => item.source === index).length / pageCount : 1;
    return sum + size * share;
  }, 0);
}

/** Motor çıktıyı bellekte kurar (ölçüm: 120 MB dosyada +300 MB); daha büyüğünde telefon uygulamayı kapatabilir. */
export const MAX_BYTES = 150 * 1024 * 1024;
export const MAX_PARTS = 100;
