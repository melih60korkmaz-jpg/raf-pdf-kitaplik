/** Sayfa sayısı arttıkça sırt kalınlaşır. */
export function spineWidth(pageCount: number | null): number {
  return pageCount === null ? 32 : Math.round(Math.min(44, Math.max(28, 26 + pageCount / 25)));
}

/** Öğeleri sırayla raflara dizer; sığmayan bir alt rafa geçer. */
export function packShelves<T>(items: T[], widthOf: (item: T) => number, rowWidth: number, gap: number): T[][] {
  const rows: T[][] = [];
  let used = 0;
  for (const item of items) {
    const width = widthOf(item);
    const row = rows[rows.length - 1];
    if (row && used + gap + width <= rowWidth) {
      row.push(item);
      used += gap + width;
    } else {
      rows.push([item]);
      used = width;
    }
  }
  return rows;
}

/** Ön kapaklı rafta her kitap aynı boydadır; telefonda dört, geniş ekranda daha çok sütun. */
export function coverGrid(screenWidth: number, padding: number, gap: number) {
  const inner = screenWidth - padding * 2;
  const columns = Math.max(4, Math.floor((inner + gap) / (112 + gap)));
  const width = Math.floor((inner - gap * (columns - 1)) / columns);
  return { columns, width, height: Math.round(width * 1.45) };
}
