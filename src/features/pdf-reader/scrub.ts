/** Parmak çubuktan yukarı uzaklaştıkça (piksel) sürükleme hızı. */
export const scrubSpeed = (away: number) => (away < 50 ? 1 : away < 110 ? 0.5 : away < 180 ? 0.2 : 0.08);

/** Sayfanın çubuktaki yeri, 0–1. */
export const pageFraction = (page: number, pageCount: number) => (pageCount > 1 ? (page - 1) / (pageCount - 1) : 1);

/** Yüzde yazımı: başlanmış iş %0, bitmemiş iş %100 görünmez. */
export function percent(value: number): string {
  const rounded = Math.round(value * 100);
  if (value > 0 && rounded === 0) return '%1';
  if (value < 1 && rounded === 100) return '%99';
  return `%${rounded}`;
}
