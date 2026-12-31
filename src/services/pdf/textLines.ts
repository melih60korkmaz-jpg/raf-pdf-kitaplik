/** Sayfadaki bir metin parçası; koordinatlar soldan ve yukarıdan ölçülür. */
export interface TextPiece {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  bold?: boolean;
}

export interface TextLine {
  text: string;
  /** Yeni paragraf, başlık veya ayrı blok bu satırla başlar. */
  paragraph: boolean;
  /** Taban çizgisinin yeri ve yazı yüksekliği (PDF birimi). */
  y?: number;
  size?: number;
  /** Satırın tamamı kalın. */
  bold?: boolean;
}

interface Line {
  pieces: TextPiece[];
  x: number;
  right: number;
  y: number;
  height: number;
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/** Aynı satırdaki parçaları bulur. Taramalar hafif eğik olduğundan yalnızca en yakın komşuyla karşılaştırılır. */
function groupLines(pieces: TextPiece[]): Line[] {
  const lines: TextPiece[][] = [];
  for (const piece of [...pieces].sort((a, b) => a.x - b.x)) {
    let best: TextPiece[] | null = null;
    let distance = Infinity;
    for (const line of lines) {
      const last = line[line.length - 1];
      const height = Math.max(last.height, piece.height);
      const dy = Math.abs(last.y - piece.y);
      // Araya giren geniş boşluk ayrı sütun veya ayrı bloktur.
      if (dy > height * 0.45 || piece.x - (last.x + last.width) > height * 2.5 || dy >= distance) continue;
      best = line;
      distance = dy;
    }
    if (best) best.push(piece);
    else lines.push([piece]);
  }
  return lines.map((line) => ({
    pieces: line,
    x: line[0].x,
    right: Math.max(...line.map((p) => p.x + p.width)),
    y: median(line.map((p) => p.y)),
    height: median(line.map((p) => p.height)),
  }));
}

function lineText({ pieces }: Line): string {
  let text = '';
  let previous: TextPiece | null = null;
  for (const piece of pieces) {
    if (previous) {
      // Kalın görünsün diye üst üste iki kez basılmış yazı bir kez okunur.
      if (previous.text === piece.text && piece.x - previous.x < piece.height * 0.2) continue;
      const gap = piece.x - (previous.x + previous.width);
      if (gap > piece.height * 0.14) text += ' ';
    }
    text += piece.text;
    previous = piece;
  }
  return text.replace(/\s+/g, ' ').trim();
}

/** İki sütunlu sayfada sütunların arasındaki boşluğun konumu. */
function findGutter(lines: Line[], left: number, right: number): number | null {
  const width = right - left;
  let best: { at: number; crossing: number } | null = null;
  for (let at = left + width * 0.35; at <= left + width * 0.65; at += width * 0.01) {
    const before = lines.filter((l) => l.right <= at);
    const after = lines.filter((l) => l.x >= at);
    const crossing = lines.length - before.length - after.length;
    if (before.length < 6 || after.length < 6 || crossing > lines.length * 0.2) continue;
    // Gerçek sütunlar geniştir ve yan yana durur; kısa satırlar veya tablo sütun sayılmaz.
    if (median(before.map((l) => l.right - l.x)) < width * 0.25 || median(after.map((l) => l.right - l.x)) < width * 0.25) continue;
    if (!best || crossing < best.crossing) best = { at, crossing };
  }
  return best?.at ?? null;
}

function readingOrder(lines: Line[]): Line[][] {
  const sorted = [...lines].sort((a, b) => a.y - b.y || a.x - b.x);
  const gutter = findGutter(sorted, Math.min(...lines.map((l) => l.x)), Math.max(...lines.map((l) => l.right)));
  if (gutter === null) {
    // Aynı hizadaki ayrı bloklar (ör. üst başlık ile sayfa numarası) soldan sağa.
    sorted.sort((a, b) => (Math.abs(a.y - b.y) < Math.min(a.height, b.height) * 0.6 ? a.x - b.x : a.y - b.y));
    return [sorted];
  }
  // Boşluğu aşan satırlar (başlıklar) sayfayı bölümlere ayırır; her bölümde önce sol sütun okunur.
  const blocks: Line[][] = [];
  let before: Line[] = [];
  let after: Line[] = [];
  const flush = () => {
    blocks.push(before, after);
    before = [];
    after = [];
  };
  for (const line of sorted) {
    if (line.right <= gutter) before.push(line);
    else if (line.x >= gutter) after.push(line);
    else {
      flush();
      blocks.push([line]);
    }
  }
  flush();
  return blocks.filter((block) => block.length > 0);
}

export function layoutLines(pieces: TextPiece[]): TextLine[] {
  const lines = groupLines(pieces.filter((p) => p.text.trim() && p.height > 0));
  if (lines.length === 0) return [];
  return readingOrder(lines).flatMap((block) => {
    const steps = block.slice(1).map((line, i) => line.y - block[i].y).filter((step) => step > 0);
    const pitch = median(steps);
    const height = median(block.map((l) => l.height));
    const long = block.filter((l) => l.right - l.x > 0.6 * Math.max(...block.map((b) => b.right - b.x)));
    const right = median(long.map((l) => l.right));
    return block.map((line, i) => {
      const above = block[i - 1];
      const below = block[i + 1];
      let paragraph = !above;
      if (above) {
        // Eğik taramada kenar da kayar; girinti komşu satırlara göre ölçülür.
        const margin = Math.min(above.x, below ? below.x : above.x);
        paragraph =
          line.y - above.y > pitch * 1.4 ||
          (line.x - margin > height * 0.7 && line.x - above.x > height * 0.7) ||
          Math.abs(line.height - above.height) > height * 0.25 ||
          above.right < right - (right - above.x) * 0.2;
      }
      return { text: lineText(line), paragraph, y: line.y, size: line.height, ...(line.pieces.every((p) => p.bold) && { bold: true }) };
    });
  });
}
