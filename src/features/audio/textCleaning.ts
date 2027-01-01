import type { TextLine } from '../../services/pdf/textLines.ts';
import { trLower, trUpper } from '../../utils/turkish.ts';

export interface Sentence {
  /** Sese verilen, okunuşu düzeltilmiş metin. */
  say: string;
  /** Sayfada işaretlenecek özgün metin. */
  mark: string;
  /** Cümleden sonraki duraklama (ms). */
  pause: number;
  /** Sayfadaki paragraf sırası. */
  paragraph?: number;
}

export interface PageText {
  page: number;
  lines: TextLine[];
}

const SENTENCE_PAUSE = 260;
const PARAGRAPH_PAUSE = 650;

const PAGE_NUMBER = /^[\W_]*(sayfa\s*)?(\d{1,4}|[ivxlc]{1,7})([\W_]*(\/|of)?[\W_]*\d{1,4})?[\W_]*$/i;
const HEADING_WORD = /^(\d+\.?\s*)?(bölüm|kısım|ünite|kitap|chapter|part)\b/i;
const ABBREVIATIONS = new Set(['dr', 'prof', 'doç', 'yrd', 'av', 'sn', 'vb', 'vs', 'bkz', 'örn', 'yy', 'no', 'st', 'mr', 'mrs', 'hz', 'alb', 'gen', 'çev', 'ed', 'cad', 'sok', 'mah']);
export const LINE_END_HYPHEN = /\p{L}[-\u00ad\u2010\u2011¬]$/u;
const ENDS = /[.!?…:;]["”’»)\]]*$/;

const ROMAN = /^(?=[IVX])(X{0,3})(IX|IV|V?I{0,3})$/;
const ORDINALS = ['', 'birinci', 'ikinci', 'üçüncü', 'dördüncü', 'beşinci', 'altıncı', 'yedinci', 'sekizinci', 'dokuzuncu'];
const TENS = ['', 'on ', 'yirmi ', 'otuz '];

/** "XIX" → "on dokuzuncu"; 1–39 arası. */
function romanOrdinal(roman: string): string | null {
  const parts = ROMAN.exec(roman);
  if (!parts) return null;
  const units = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'].indexOf(parts[2]);
  const tens = parts[1].length;
  return units ? TENS[tens] + ORDINALS[units] : ['', 'onuncu', 'yirminci', 'otuzuncu'][tens];
}

const edgeKey = (line: string) => trLower(line.replace(/\d+/g, '')).replace(/[^\p{L}]+/gu, ' ').trim();
const edgesOf = (lines: TextLine[]) => [...lines.slice(0, 2), ...lines.slice(-2)].map((l) => edgeKey(l.text));

/** Eski Türkçe PDF'lerde yanlış kodlanan harfler: "þimdi" → "şimdi". */
export function fixEncoding(text: string): string {
  if (!/[þðýÞÐÝ]/.test(text) || /[şğıŞĞİ]/.test(text)) return text;
  const letters: Record<string, string> = { þ: 'ş', ð: 'ğ', ý: 'ı', Þ: 'Ş', Ð: 'Ğ', Ý: 'İ' };
  return text.replace(/[þðýÞÐÝ]/g, (c) => letters[c]);
}

/** Sayfa numaralarını ve komşu sayfalarda yinelenen üst/alt bilgileri ayıklar. */
export function removeFurniture({ page, lines }: PageText, others: PageText[]): TextLine[] {
  const repeated = new Set(others.flatMap((o) => edgesOf(o.lines)).filter((key) => key.length > 2));
  // "Teşekkür 17" veya "18 Teşekkür": kısa kenar satırında sayfaya yakın bir numara.
  const numbered = (text: string) => {
    const number = /^(\d{1,4})\s+\p{L}|\p{L}\S*\s+(\d{1,4})$/u.exec(text);
    return !!number && text.length < 70 && !ENDS.test(text) && !HEADING_WORD.test(text) && Math.abs(+(number[1] ?? number[2]) - page) <= 40;
  };
  const isNumber = (line?: TextLine) => !!line && PAGE_NUMBER.test(line.text);
  return lines.filter((line, i) => {
    const top = i < 2;
    if (!top && i < lines.length - 2) return true;
    if (isNumber(line) || numbered(line.text) || repeated.has(edgeKey(line.text))) return false;
    // Numarayla aynı hizada ayrı duran kısa üst başlık.
    const partner = top ? lines[1 - i] : lines[lines.length - 1 - (i === lines.length - 1 ? 1 : 0)];
    const short = line.text.length < 50 && !ENDS.test(line.text) && !LINE_END_HYPHEN.test(line.text) && !HEADING_WORD.test(line.text);
    return !(top && short && isNumber(partner));
  });
}

export interface Paragraph {
  text: string;
  /** Paragrafın ilk ve son satırı. */
  first: TextLine;
  last: TextLine;
}

/** Satırları paragraflara birleştirir; satır sonunda tireyle bölünen sözcükler tekrar tek parça olur. */
export function joinLines(lines: TextLine[]): Paragraph[] {
  const paragraphs: Paragraph[] = [];
  for (const source of lines) {
    const line = source.text.trim();
    if (!line) continue;
    const current = paragraphs[paragraphs.length - 1];
    const text = current?.text;
    const lower = /^["“‘(]?\p{Ll}/u.test(line);
    // Cümle bitmemiş ve küçük harfle sürüyorsa görünen boşluk paragraf değildir.
    const joins = text !== undefined && (!source.paragraph || (lower && !ENDS.test(text)) || (lower && LINE_END_HYPHEN.test(text)));
    if (!joins) {
      paragraphs.push({ text: line, first: source, last: source });
      continue;
    }
    current.text = lower && LINE_END_HYPHEN.test(text) ? text.slice(0, -1) + line : `${text} ${line}`;
    current.last = source;
  }
  return paragraphs.map((p) => ({ ...p, text: p.text.replace(/\s+/g, ' ') }));
}

export const toParagraphs = (lines: TextLine[]): string[] => joinLines(lines).map((p) => p.text);

export function splitSentences(text: string): string[] {
  const sentences: string[] = [];
  let start = 0;
  for (const match of text.matchAll(/[.!?…]+["”’»)\]]*\s+/g)) {
    const end = match.index + match[0].length;
    const next = text[end] ?? '';
    const word = /(\p{L}+)$/u.exec(text.slice(start, match.index))?.[1] ?? '';
    // "Dr. Ayşe", "A. Hamdi", "3. bölüm" veya içindekiler noktaları cümle sonu değildir.
    if (match[0].startsWith('.') && (ABBREVIATIONS.has(trLower(word)) || word.length === 1 || /^\.{4}/.test(match[0]))) continue;
    // "II. Mehmet", "1. Dünya Savaşı"
    if (match[0].startsWith('.') && ((word.length > 1 && ROMAN.test(word)) || /(?<!\d)\d{1,2}$/.test(text.slice(start, match.index)))) continue;
    if (next && next !== trUpper(next) && /\p{L}/u.test(next)) continue;
    sentences.push(text.slice(start, end).trim());
    start = end;
  }
  sentences.push(text.slice(start).trim());
  return sentences.filter(Boolean);
}

/** Çok uzun cümleyi anlam yerinden böler; ses her parçada nefes alır. */
function breathe(sentence: string, maxLength = 420): string[] {
  const parts: string[] = [];
  let rest = sentence;
  while (rest.length > maxLength) {
    const cut = ['; ', ': ', ', ', ' '].map((mark) => rest.lastIndexOf(mark, maxLength) + mark.trim().length).find((at) => at > maxLength / 3) ?? maxLength;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  return [...parts, rest].filter(Boolean);
}

const SPOKEN: [RegExp, string][] = [
  [/\bProf\./g, 'Profesör'],
  [/\bDoç\./g, 'Doçent'],
  [/\bYrd\./g, 'Yardımcı'],
  [/\bDr\./g, 'Doktor'],
  [/\bAv\./g, 'Avukat'],
  [/\bSn\./g, 'Sayın'],
  [/\bHz\./g, 'Hazreti'],
  [/\bM\. ?Ö\./g, 'milattan önce'],
  [/\bM\. ?S\./g, 'milattan sonra'],
  [/\b[Bb]kz\./g, 'bakınız'],
  [/(?<!\p{L})[Öö]rn\./gu, 'örneğin'],
  [/\bvb\.?(?=\s|$|[,;)])/g, 've benzeri'],
  [/\bvs\.?(?=\s|$|[,;)])/g, 'vesaire'],
  [/\byy\./g, 'yüzyıl'],
  [/(?<!\p{L})s\. ?(?=\d)/gu, 'sayfa '],
];

/** Metni kulağa doğal gelecek biçime getirir; sayfadaki yazı değişmez. */
export function toSpeech(sentence: string): string {
  let text = sentence
    .replace(/[\ufb00-\ufb04]/g, (c) => c.normalize('NFKC'))
    .replace(/[\u00ad\u200b-\u200d\ufeff]/g, '')
    .replace(/[`´‘]/g, '’')
    // Aralıklı basılmış başlık: "T e ş e k k ü r"
    .replace(/(?<![\p{L}\d])(?:\p{L} ){3,}\p{L}(?![\p{L}\d])/gu, (word) => word.replace(/ /g, ''))
    .replace(/(?:https?:\/\/|www\.)\S+/gi, 'internet adresi')
    // İçindekiler noktaları ve dipnot numaraları okunmaz.
    .replace(/\s*(?:\.\s?){4,}/g, ', ')
    .replace(/\s*\[\d{1,3}(?:[,–-]\s?\d{1,3})*\]/g, '')
    .replace(/(\p{Ll}{2}[.,;:!?]?["”’]?)\d{1,3}(?=\s|$|[.,;])/gu, '$1')
    .replace(/[¹²³⁰⁴-⁹]+/g, '')
    .replace(/%\s?(\d)/g, 'yüzde $1')
    .replace(/&/g, ' ve ')
    .replace(/[•■□▪●◆★*_|~^#<>=\\{}]+/g, ' ');
  for (const [pattern, spoken] of SPOKEN) text = text.replace(pattern, spoken);
  // "II. Mehmet" ve "XIX. yüzyıl"; tek harf ("V. Woolf") ad baş harfi olabilir.
  text = text.replace(/(?<!\p{L})([IVX]{2,}|[IVX](?=\. (?:yüzyıl|bölüm|Dünya)))\.(?=\s\p{L})/gu, (all, roman: string) => romanOrdinal(roman) ?? all);
  // Taramada virgül yerine çıkan nokta: "Barron. söz konusu". "3. bölüm" ve "A. ile" korunur.
  text = text.replace(/(\p{L}{2})\.(?=\s\p{Ll})/gu, '$1,');
  // Büyük harfli başlıklar harf harf okunmasın.
  text = text.replace(/(?<!\p{L})\p{Lu}{4,}(?!\p{L})/gu, (word) => (ROMAN.test(word) || !/[AEIİOÖUÜÂÎÛ]/.test(word) ? word : word[0] + trLower(word.slice(1))));
  return text
    .replace(/^[\s–—-]+/, '')
    .replace(/\s+([.,;:!?…])/g, '$1')
    .replace(/,{2,}/g, ',')
    .replace(/\s+/g, ' ')
    .trim();
}

/** `head`, önceki sayfada yarım kalan `tail` paragrafının devamı mı? */
export const continues = (tail: string | undefined, head: string | undefined): boolean =>
  !!tail && !!head && !/[.!?…]["”’»)\]]*$/.test(tail) && /^["“‘(]?\p{Ll}/u.test(head);

/**
 * Bir sayfanın okunacak cümleleri. Sayfa sonunda yarım kalan cümle sonraki sayfadan tamamlanır ve orada yinelenmez.
 * `pages`, sayfanın kendisini ve yakın komşularını içerir.
 */
export function pageSentences(page: number, pages: PageText[]): Sentence[] {
  const known = pages.map((p) => ({ ...p, lines: p.lines.map((l) => ({ ...l, text: fixEncoding(l.text) })) }));
  const paragraphsOf = (n: number) => {
    const own = known.find((p) => p.page === n);
    return own ? toParagraphs(removeFurniture(own, known.filter((p) => p.page !== n))) : [];
  };
  const own = paragraphsOf(page);
  const previous = paragraphsOf(page - 1);
  const next = paragraphsOf(page + 1);

  const result: Sentence[] = [];
  own.forEach((paragraph, i) => {
    let sentences = splitSentences(paragraph);
    if (i === 0 && continues(previous[previous.length - 1], paragraph)) sentences = sentences.slice(1);
    const last = i === own.length - 1;
    const carried = last && continues(paragraph, next[0]) ? splitSentences(next[0])[0] : '';
    sentences.forEach((sentence, j) => {
      const ends = j === sentences.length - 1;
      const joined = ends && carried ? toParagraphs([{ text: sentence, paragraph: true }, { text: carried, paragraph: false }])[0] : sentence;
      // İşaret, parça sayısı aynı kaldıkça parçayı; sayfayı aşan bölümde bu sayfadaki cümleyi gösterir.
      const parts = breathe(joined);
      parts.forEach((part, k) => {
        const say = toSpeech(part);
        if (!/[\p{L}\d]/u.test(say)) return;
        result.push({
          say,
          mark: joined === sentence ? part : sentence,
          paragraph: i,
          pause: k < parts.length - 1 ? 0 : ends ? PARAGRAPH_PAUSE : SENTENCE_PAUSE,
        });
      });
    });
  });
  return result;
}
