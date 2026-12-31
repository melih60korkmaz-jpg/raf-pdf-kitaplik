import { trLower } from '../../utils/turkish.ts';

/** PDF metni sözcükleri parçalara böler; boşluk ve satır sonu tireleri yok sayılarak eşleştirilir. */
export function compact(text: string): { value: string; map: number[] } {
  let value = '';
  const map: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (/[\s\u00ad\u2010\u2011¬-]/.test(char)) continue;
    // Tek tek küçültmek uzunluğu korur, böylece konum eşlemesi bozulmaz.
    value += trLower(char)[0] ?? char;
    map.push(i);
  }
  return { value, map };
}

/** `text` içindeki eşleşmelerin [başlangıç, bitiş) aralıkları. */
export function findAll(text: string, query: string, limit = Infinity): [number, number][] {
  const needle = compact(query.normalize('NFC')).value;
  if (!needle) return [];
  const { value, map } = compact(text);
  const found: [number, number][] = [];
  for (let at = value.indexOf(needle); at !== -1 && found.length < limit; at = value.indexOf(needle, at + needle.length)) {
    found.push([map[at], map[at + needle.length - 1] + 1]);
  }
  return found;
}

/** Bölüm adının sayfadaki yeri; önce başlıklarda aranır, bulunamazsa -1. */
export function headingIndex(parts: { text: string; heading: boolean }[], title: string): number {
  const plain = (text: string) => trLower(text).replace(/[^\p{L}\d]+/gu, '');
  const wanted = plain(title);
  if (!wanted) return -1;
  const same = (text: string) => {
    const own = plain(text);
    return own === wanted || (own.length > 3 && wanted.length > 3 && (own.startsWith(wanted) || own.endsWith(wanted) || wanted.endsWith(own)));
  };
  const heading = parts.findIndex((p) => p.heading && same(p.text));
  return heading >= 0 ? heading : parts.findIndex((p) => plain(p.text) === wanted);
}
