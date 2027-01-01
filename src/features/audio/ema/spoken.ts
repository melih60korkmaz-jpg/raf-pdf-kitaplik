import { trLower } from '../../../utils/turkish.ts';
import { toSpeech } from '../textCleaning.ts';

/** Ema yalnızca harf okur: sayı, tarih, birim ve kısaltmalar burada yazıya çevrilir. */

const UNITS = ['', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'];
const TENS = ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen', 'doksan'];
const SCALES = ['', 'bin', 'milyon', 'milyar', 'trilyon'];
const MONTHS = ['ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık'];

export function numberWords(digits: string): string {
  const zeros = /^0*/.exec(digits)![0].length;
  if (zeros === digits.length) return Array(zeros).fill('sıfır').join(' ');
  const rest = digits.slice(zeros);
  const words: string[] = Array(zeros).fill('sıfır');
  if (rest.length > 15) return [...words, ...[...rest].map((d) => UNITS[+d] || 'sıfır')].join(' ');
  for (let end = rest.length, groups = Math.ceil(rest.length / 3), i = groups - 1; i >= 0; i--) {
    const group = +rest.slice(Math.max(0, end - 3 * (i + 1)), end - 3 * i);
    if (!group) continue;
    const hundred = Math.floor(group / 100);
    // "yüz" ve "bin" başına "bir" almaz.
    if (hundred) words.push(...(hundred > 1 ? [UNITS[hundred]] : []), 'yüz');
    if (group % 100 >= 10) words.push(TENS[Math.floor((group % 100) / 10)]);
    if (group % 10 && !(i === 1 && group === 1)) words.push(UNITS[group % 10]);
    if (i) words.push(SCALES[i]);
  }
  return words.join(' ');
}

const ORDINAL: Record<string, string> = {
  sıfır: 'sıfırıncı', bir: 'birinci', iki: 'ikinci', üç: 'üçüncü', dört: 'dördüncü', beş: 'beşinci', altı: 'altıncı', yedi: 'yedinci', sekiz: 'sekizinci', dokuz: 'dokuzuncu',
  on: 'onuncu', yirmi: 'yirminci', otuz: 'otuzuncu', kırk: 'kırkıncı', elli: 'ellinci', altmış: 'altmışıncı', yetmiş: 'yetmişinci', seksen: 'sekseninci', doksan: 'doksanıncı',
  yüz: 'yüzüncü', bin: 'bininci', milyon: 'milyonuncu', milyar: 'milyarıncı', trilyon: 'trilyonuncu',
};
export const ordinalWords = (digits: string) => numberWords(digits).replace(/\S+$/, (last) => ORDINAL[last] ?? last);

const UNIT_NAMES: Record<string, string> = {
  kg: 'kilogram', gr: 'gram', g: 'gram', mg: 'miligram', km: 'kilometre', m: 'metre', cm: 'santimetre', mm: 'milimetre', lt: 'litre', ml: 'mililitre',
  'm²': 'metrekare', 'm³': 'metreküp', 'km²': 'kilometrekare', 'km/s': 'kilometre hızla', 'km/h': 'kilometre hızla', '°C': 'derece', '°': 'derece', dk: 'dakika', sn: 'saniye',
};
const MONEY: Record<string, string> = { TL: 'lira', '₺': 'lira', $: 'dolar', '€': 'avro', '£': 'sterlin' };

const LETTERS: Record<string, string> = {
  A: 'a', B: 'be', C: 'ce', Ç: 'çe', D: 'de', E: 'e', F: 'fe', G: 'ge', Ğ: 'ğe', H: 'he', I: 'ı', İ: 'i', J: 'je', K: 'ke', L: 'le', M: 'me', N: 'ne', O: 'o', Ö: 'ö',
  P: 'pe', Q: 'kü', R: 're', S: 'se', Ş: 'şe', T: 'te', U: 'u', Ü: 'ü', V: 've', W: 'dabılyu', X: 'iks', Y: 'ye', Z: 'ze',
};
/** Ünlüsü olduğu hâlde harf harf okunan kısaltmalar; başlıklardaki "VE", "BU" gibi sözcükler bölünmesin diye sayılıdır. */
const SPELLED = new Set(['ABD', 'AB', 'AKP', 'AVM', 'AŞ', 'DNA', 'RNA', 'IQ', 'EQ', 'FBI', 'CIA', 'ATM', 'ÖSYM', 'SMS', 'İÖ', 'İS']);

/** Kitaplarda sık geçen yabancı adların okunuşu. */
const NAMES: Record<string, string> = {
  shakespeare: 'şekspir', freud: 'froyd', nietzsche: 'niçe', goethe: 'göte', jung: 'yung', descartes: 'dekart', rousseau: 'ruso', voltaire: 'volter', camus: 'kamü', sartre: 'sartr',
  hugo: 'ügo', balzac: 'balzak', proust: 'prust', foucault: 'fuko', bourdieu: 'burdiyö', montaigne: 'monteyn', dickens: 'dikıns', wilde: 'vayld', woolf: 'vulf', joyce: 'coys',
  hemingway: 'hemingvey', steinbeck: 'staynbek', faulkner: 'foknır', fitzgerald: 'fitscerıld', orwell: 'orvel', huxley: 'haksli', tolkien: 'tolkin', rowling: 'rovling', twain: 'tveyn',
  poe: 'po', einstein: 'aynştayn', newton: 'nivtın', darwin: 'darvin', marx: 'marks', engels: 'engıls', hegel: 'hegıl', schopenhauer: 'şopenhavır', wittgenstein: 'vitgenştayn',
  heidegger: 'haydegır', zweig: 'tsvayg', hesse: 'hese', brecht: 'breht', churchill: 'çörçil', roosevelt: 'ruzvelt', washington: 'vaşington', york: 'york', james: 'ceyms', john: 'con',
  george: 'corc', charles: 'çarls', william: 'vilyım', michael: 'maykıl', jean: 'jan', jack: 'cek', joseph: 'cozef', richard: 'riçırd', facebook: 'feysbuk', google: 'gugıl', twitter: 'tvitır',
};

const SUFFIX = "(?:['’](\\p{Ll}{1,7})(?!\\p{L}))?";
const re = (pattern: string) => new RegExp(pattern, 'gu');
const join = (words: string, suffix?: string) => {
  if (!suffix) return words;
  // "12'nci", "5'inci"
  if (/^[ıiuü]?nc[ıiuü]/.test(suffix)) return words.replace(/\S+$/, (last) => ORDINAL[last] ?? last) + suffix.replace(/^[ıiuü]?nc[ıiuü]/, '');
  // "dört" ünlüyle başlayan ekte yumuşar: "4'ü" → "dördü"
  return (/^[aeıioöuü]/.test(suffix) ? words.replace(/dört$/, 'dörd') : words) + suffix;
};
const plain = (number: string) => {
  const [whole, part] = number.replace(/\.(?=\d{3}(?!\d))/g, '').split(',');
  return numberWords(whole) + (part ? ` virgül ${numberWords(part)}` : '');
};
const NUMBER = '\\d{1,3}(?:\\.\\d{3})+(?:,\\d+)?|\\d+(?:,\\d+)?';
const START = '(?<![\\p{L}\\d.,])';

export function spokenTurkish(input: string): string {
  let text = toSpeech(input)
    .replace(/(?<!\p{L})M\.?Ö\.?(?!\p{L})/gu, 'milattan önce')
    .replace(/(?<!\p{L})M\.?S\.?(?=\s*\d)/gu, 'milattan sonra ');
  text = text.replace(re(`(?<!\\p{L})(\\p{Lu}{2,6})(?!\\p{L})${SUFFIX}`), (all, word: string, suffix?: string) => {
    if (MONEY[word] || (!SPELLED.has(word) && /[AEIİOÖUÜ]/.test(word))) return all;
    return join([...word].map((c) => LETTERS[c] ?? c).join(' '), suffix);
  });
  text = text
    .replace(re(`${START}(\\d{1,2})[./](\\d{1,2})[./](\\d{4})(?!\\d)${SUFFIX}`), (all, d: string, m: string, y: string, s?: string) =>
      +d >= 1 && +d <= 31 && MONTHS[+m - 1] ? `${numberWords(String(+d))} ${MONTHS[+m - 1]} ${join(numberWords(y), s)}` : all)
    .replace(re(`((?<=[Ss]aat )\\d{1,2}[.:]|${START}\\d{1,2}:)([0-5]\\d)(?!\\d)${SUFFIX}`), (_, h: string, m: string, s?: string) =>
      join(numberWords(String(parseInt(h, 10))) + (+m ? ` ${numberWords(m)}` : ''), s))
    .replace(re(`([₺$€£])\\s?(${NUMBER})`), (_, sign: string, n: string) => `${plain(n)} ${MONEY[sign]}`)
    .replace(re(`${START}(${NUMBER})\\s?(TL(?!\\p{L})|[₺$€£])`), (_, n: string, sign: string) => `${plain(n)} ${MONEY[sign]}`)
    .replace(re(`%\\s?(?=\\d)`), 'yüzde ')
    .replace(re(`${START}(${NUMBER})\\s?%`), (_, n: string) => `yüzde ${plain(n)}`)
    .replace(re(`${START}(${NUMBER})\\s?(km/[sh]|km²|m²|m³|°C|°|kg|gr|mg|km|cm|mm|lt|ml|dk|sn|m|g)(?![\\p{L}\\d²³/])`), (_, n: string, unit: string) => `${plain(n)} ${UNIT_NAMES[unit]}`)
    .replace(re(`${START}(\\d{1,4})\\s?[-–]\\s?(\\d{1,4})(?![\\d\\-–])`), (all, a: string, b: string) => (+a < +b ? `${a} ${a.length === 4 ? 'ile' : 'ila'} ${b}` : all))
    .replace(re(`${START}(\\d{1,3})\\/(\\d{1,3})(?![\\d/])`), '$1 bölü $2')
    .replace(re(`${START}(\\d+)\\.(\\d{1,2}|\\d{4,})(?![\\d.])${SUFFIX}`), (_, a: string, b: string, s?: string) => `${numberWords(a)} nokta ${join(numberWords(b), s)}`)
    .replace(re(`${START}(\\d+)\\.(?=\\s+\\p{Ll})|${START}(\\d{1,2})\\.(?=\\s+\\p{Lu})`), (_, a?: string, b?: string) => ordinalWords(a ?? b!))
    .replace(re(`(${NUMBER})${SUFFIX}`), (_, n: string, s: string | undefined, at: number, all: string) => {
      const before = /\p{L}$/u.test(all.slice(0, at)) ? ' ' : '';
      const after = !s && /^\p{L}/u.test(all.slice(at + n.length)) ? ' ' : '';
      return before + join(plain(n), s) + after;
    })
    .replace(/\+/g, ' artı ')
    .replace(/(?<!\p{L})\p{Lu}\p{Ll}+(?!\p{Ll})/gu, (word) => NAMES[trLower(word).replace(/ı/g, 'i')] ?? word);
  return alphabet(text);
}

const VOCAB = new Set(' !"%&\'(),-./:;?abcdefghijklmnopqrstuvwxyzçöüğış');

/** Modelin tanıdığı harflere indirir: "İ" → "i", "â" → "a", tanınmayan işaret → boşluk. */
function alphabet(text: string): string {
  const plainText = trLower(text.replace(/[’‘ʼ´`]/g, "'").replace(/[“”„«»]/g, '"').replace(/[–—−]/g, '-').replace(/…/g, '...'));
  return [...plainText]
    .map((c) => (VOCAB.has(c) ? c : [...c.normalize('NFKD')].filter((x) => VOCAB.has(x)).join('') || ' '))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

const LIMIT = 180;
const CUTS: [RegExp, number][] = [[/[.!?]+["')]*(?= )/g, 0.25], [/[,;:](?= )/g, 0.12], [/\S(?= )/g, 0.12]];

/** Model bir kerede yaklaşık on saniye okur; uzun metin cümle, virgül veya sözcük arasından bölünür. */
export function pieces(text: string): { text: string; pause: number }[] {
  const out: { text: string; pause: number }[] = [];
  let rest = text.trim();
  while (rest) {
    let cut = rest.length;
    let pause = 0;
    if (rest.length > LIMIT) {
      cut = LIMIT;
      for (const [mark, gap] of CUTS) {
        const ends = [...rest.slice(0, LIMIT + 2).matchAll(mark)].map((m) => m.index + m[0].length).filter((end) => end <= LIMIT);
        if (!ends.length) continue;
        cut = ends[ends.length - 1];
        pause = gap;
        break;
      }
    }
    const piece = rest.slice(0, cut).trim();
    rest = rest.slice(cut).trim();
    if (/\p{L}/u.test(piece)) out.push({ text: /[.!?]["')]*$/.test(piece) ? piece : `${piece.replace(/[,;:\- ]+$/, '')}.`, pause });
  }
  if (out.length) out[out.length - 1].pause = 0;
  return out;
}
