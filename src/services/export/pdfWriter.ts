/**
 * Metin bloklarını A4 PDF'e dizer. Yerel modül gerektirmez. Türkçe harfler için yazı tipi dosyanın içine gömülür
 * ve metin seçilip aranabilir. Yazı tipinde bulunmayan harfler (ör. Arapça, emoji) kutu olarak görünür.
 */
import type { Block } from './exportData.ts';

const WIDTH = 595;
const HEIGHT = 842;
const MARGIN = 56;

const STYLES: Record<Block['style'], { bold: boolean; size: number; before: number; indent: number; gray: number }> = {
  title: { bold: true, size: 20, before: 0, indent: 0, gray: 0.1 },
  section: { bold: true, size: 14, before: 18, indent: 0, gray: 0.1 },
  item: { bold: true, size: 11, before: 10, indent: 0, gray: 0.1 },
  text: { bold: false, size: 11, before: 4, indent: 0, gray: 0.1 },
  quote: { bold: false, size: 11, before: 8, indent: 14, gray: 0.25 },
  meta: { bold: false, size: 9, before: 3, indent: 0, gray: 0.45 },
};

class Font {
  readonly used = new Map<number, number>();
  private readonly view: DataView;
  private readonly tables = new Map<string, number>();
  private readonly glyphs = new Map<number, number>();
  private readonly metrics: number;
  readonly unitsPerEm: number;
  readonly ascent: number;
  readonly descent: number;
  readonly box: number[];

  constructor(readonly bytes: Uint8Array) {
    const view = (this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    for (let i = 0; i < view.getUint16(4); i++) {
      const at = 12 + i * 16;
      this.tables.set(String.fromCharCode(...bytes.subarray(at, at + 4)), view.getUint32(at + 8));
    }
    const head = this.table('head');
    this.unitsPerEm = view.getUint16(head + 18);
    this.box = [36, 38, 40, 42].map((o) => this.scale(view.getInt16(head + o)));
    const hhea = this.table('hhea');
    this.ascent = this.scale(view.getInt16(hhea + 4));
    this.descent = this.scale(view.getInt16(hhea + 6));
    this.metrics = view.getUint16(hhea + 34);
    this.readCharacters();
  }

  private table(name: string): number {
    const at = this.tables.get(name);
    if (at === undefined) throw new Error(`Yazı tipinde ${name} yok`);
    return at;
  }

  private scale = (value: number) => Math.round((value * 1000) / this.unitsPerEm);

  /** cmap biçim 4: Unicode temel düzlemi. */
  private readCharacters() {
    const { view } = this;
    const cmap = this.table('cmap');
    for (let i = 0; i < view.getUint16(cmap + 2); i++) {
      const at = cmap + view.getUint32(cmap + 4 + i * 8 + 4);
      if (view.getUint16(at) !== 4) continue;
      const segments = view.getUint16(at + 6);
      for (let s = 0; s < segments; s += 2) {
        const end = view.getUint16(at + 14 + s);
        const start = view.getUint16(at + 16 + segments + s);
        const delta = view.getUint16(at + 16 + segments * 2 + s);
        const rangeAt = at + 16 + segments * 3 + s;
        const range = view.getUint16(rangeAt);
        for (let code = start; code <= end && code < 0xffff; code++) {
          const raw = range ? view.getUint16(rangeAt + range + (code - start) * 2) : code;
          this.glyphs.set(code, range && !raw ? 0 : (raw + delta) & 0xffff);
        }
      }
      return;
    }
    throw new Error('Yazı tipinde Unicode tablosu yok');
  }

  /** 1000 birimlik genişlik. */
  advance(glyph: number): number {
    return this.scale(this.view.getUint16(this.table('hmtx') + Math.min(glyph, this.metrics - 1) * 4));
  }

  width(text: string, size: number): number {
    let sum = 0;
    for (const char of text) sum += this.advance(this.glyphs.get(char.codePointAt(0)!) ?? 0);
    return (sum * size) / 1000;
  }

  encode(text: string): string {
    let hex = '';
    for (const char of text) {
      const code = char.codePointAt(0)!;
      const glyph = this.glyphs.get(code) ?? 0;
      if (glyph) this.used.set(glyph, code);
      hex += hex4(glyph);
    }
    return hex;
  }
}

const hex4 = (value: number) => value.toString(16).padStart(4, '0');

function wrap(font: Font, text: string, size: number, limit: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.normalize('NFC').replace(/\t/g, ' ').replace(/[\u0000-\u0009\u000b-\u001f\u200b-\u200f\ufeff]/g, '').split('\n')) {
    let line = '';
    let width = 0;
    for (let word of paragraph.split(/ +/)) {
      let wordWidth = font.width(word, size);
      const space = line ? font.width(' ', size) : 0;
      if (line && width + space + wordWidth > limit) {
        lines.push(line);
        line = '';
        width = 0;
      }
      // Satıra sığmayan tek sözcük (ör. uzun bağlantı) harflerden bölünür.
      while (wordWidth > limit) {
        const chars = [...word];
        let count = chars.length;
        while (count > 1 && font.width(chars.slice(0, count).join(''), size) > limit) count = Math.max(1, Math.min(count - 1, Math.floor((count * limit) / font.width(chars.slice(0, count).join(''), size)) + 1));
        lines.push(chars.slice(0, count).join(''));
        word = chars.slice(count).join('');
        wordWidth = font.width(word, size);
      }
      width += (line ? space : 0) + wordWidth;
      line = line ? `${line} ${word}` : word;
    }
    lines.push(line);
  }
  return lines;
}

export function toPdf(blocks: Block[], fontFiles: { regular: Uint8Array; bold: Uint8Array }, title: string): Uint8Array {
  const regular = new Font(fontFiles.regular);
  const bold = new Font(fontFiles.bold);
  const pages: string[][] = [];
  let y = 0;
  const newPage = () => {
    pages.push([]);
    y = HEIGHT - MARGIN;
  };
  newPage();
  blocks.forEach((block, index) => {
    const { bold: heavy, size, before, indent, gray } = STYLES[block.style];
    const font = heavy ? bold : regular;
    const lead = size * 1.45;
    const lines = wrap(font, block.style === 'quote' ? `“${block.text}”` : block.text, size, WIDTH - MARGIN * 2 - indent);
    // Her kitap yeni sayfada başlar; başlık sayfa sonunda tek başına kalmaz.
    const needed = heavy ? before + lead * lines.length + 40 : before + lead;
    if ((block.style === 'title' && index > 0) || (y - needed < MARGIN && pages[pages.length - 1].length)) newPage();
    else y -= before;
    for (const line of lines) {
      if (y - lead < MARGIN) newPage();
      y -= lead;
      if (line) pages[pages.length - 1].push(`${gray} g BT /${heavy ? 'B' : 'R'} ${size} Tf ${MARGIN + indent} ${y.toFixed(1)} Td <${font.encode(line)}> Tj ET`);
    }
  });
  pages.forEach((page, i) => {
    const label = `${i + 1} / ${pages.length}`;
    page.push(`0.5 g BT /R 8 Tf ${((WIDTH - regular.width(label, 8)) / 2).toFixed(1)} 28 Td <${regular.encode(label)}> Tj ET`);
  });

  const out = new PdfFile();
  const root = out.reserve();
  const tree = out.reserve();
  const fonts = [['R', regular, 'Lora-Regular'], ['B', bold, 'Lora-Bold']] as const;
  const resources = `<</Font<<${fonts.map(([key, font, name]) => `/${key} ${addFont(out, font, name)} 0 R`).join('')}>>>>`;
  const kids = pages.map((content) => {
    const stream = out.stream('', ascii(content.join('\n')));
    return out.add(`<</Type/Page/Parent ${tree} 0 R/MediaBox[0 0 ${WIDTH} ${HEIGHT}]/Resources ${resources}/Contents ${stream} 0 R>>`);
  });
  out.fill(tree, `<</Type/Pages/Count ${kids.length}/Kids[${kids.map((k) => `${k} 0 R`).join(' ')}]>>`);
  out.fill(root, `<</Type/Catalog/Pages ${tree} 0 R/Lang(tr)>>`);
  const info = out.add(`<</Title<feff${utf16(title)}>/Producer(Okuraf)>>`);
  return out.finish(root, info);
}

const utf16 = (text: string) => Array.from({ length: text.length }, (_, i) => hex4(text.charCodeAt(i))).join('');

function addFont(out: PdfFile, font: Font, name: string): number {
  const file = out.stream(`/Length1 ${font.bytes.length}`, font.bytes);
  const descriptor = out.add(
    `<</Type/FontDescriptor/FontName/${name}/Flags 4/FontBBox[${font.box.join(' ')}]/ItalicAngle 0/Ascent ${font.ascent}/Descent ${font.descent}/CapHeight 700/StemV 80/FontFile2 ${file} 0 R>>`,
  );
  const glyphs = [...font.used].sort(([a], [b]) => a - b);
  const widths = glyphs.map(([glyph]) => `${glyph}[${font.advance(glyph)}]`).join('');
  const descendant = out.add(
    `<</Type/Font/Subtype/CIDFontType2/BaseFont/${name}/CIDSystemInfo<</Registry(Adobe)/Ordering(Identity)/Supplement 0>>/FontDescriptor ${descriptor} 0 R/CIDToGIDMap/Identity/DW ${font.advance(0)}/W[${widths}]>>`,
  );
  // Seçme ve arama için harf karşılıkları; biçim her blokta en çok 100 satıra izin verir.
  const maps: string[] = [];
  for (let i = 0; i < glyphs.length; i += 100) {
    const part = glyphs.slice(i, i + 100);
    maps.push(`${part.length} beginbfchar\n${part.map(([glyph, code]) => `<${hex4(glyph)}> <${hex4(code)}>`).join('\n')}\nendbfchar`);
  }
  const unicode = out.stream(
    '',
    ascii(
      `/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CIDSystemInfo <</Registry(Adobe)/Ordering(UCS)/Supplement 0>> def /CMapName /Adobe-Identity-UCS def /CMapType 2 def\n1 begincodespacerange <0000> <ffff> endcodespacerange\n${maps.join('\n')}\nendcmap CMapName currentdict /CMap defineresource pop end end`,
    ),
  );
  return out.add(`<</Type/Font/Subtype/Type0/BaseFont/${name}/Encoding/Identity-H/DescendantFonts[${descendant} 0 R]/ToUnicode ${unicode} 0 R>>`);
}

function ascii(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 0xff;
  return bytes;
}

class PdfFile {
  private readonly objects: Uint8Array[][] = [];

  reserve(): number {
    return this.objects.push([]);
  }
  fill(id: number, body: string) {
    this.objects[id - 1] = [ascii(body)];
  }
  add(body: string): number {
    return this.objects.push([ascii(body)]);
  }
  stream(entries: string, data: Uint8Array): number {
    return this.objects.push([ascii(`<<${entries}/Length ${data.length}>>stream\n`), data, ascii('\nendstream')]);
  }
  finish(root: number, info: number): Uint8Array {
    const parts: Uint8Array[] = [ascii('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n')];
    let length = parts[0].length;
    const push = (part: Uint8Array) => {
      parts.push(part);
      length += part.length;
    };
    const offsets = this.objects.map((object, i) => {
      const offset = length;
      push(ascii(`${i + 1} 0 obj\n`));
      object.forEach(push);
      push(ascii('\nendobj\n'));
      return offset;
    });
    const start = length;
    push(
      ascii(
        `xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${offsets.length + 1}/Root ${root} 0 R/Info ${info} 0 R>>\nstartxref\n${start}\n%%EOF\n`,
      ),
    );
    const result = new Uint8Array(length);
    let at = 0;
    for (const part of parts) {
      result.set(part, at);
      at += part.length;
    }
    return result;
  }
}
