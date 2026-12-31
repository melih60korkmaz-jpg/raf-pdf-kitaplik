/** Okuma temaları ve renk hesapları; hem uygulama hem WebView içindeki motor kullanır. */
export interface ReadingColors {
  background: string;
  text: string;
}

export interface ReadingTheme extends ReadingColors {
  id: string;
  name: string;
  custom?: boolean;
}

export const ORIGINAL_THEME = 'white';

export const READING_THEMES: ReadingTheme[] = [
  { id: ORIGINAL_THEME, name: 'Original White', background: '#FFFFFF', text: '#222222' },
  { id: 'warm-paper', name: 'Warm Paper', background: '#F4EBDD', text: '#493D30' },
  { id: 'sage', name: 'Sage', background: '#E5E9E2', text: '#303A32' },
  { id: 'mist-blue', name: 'Mist Blue', background: '#E4EAF0', text: '#344454' },
  { id: 'vintage-paper', name: 'Vintage Paper', background: '#E9E4D8', text: '#494437' },
  { id: 'lavender', name: 'Lavender', background: '#E8E5EF', text: '#40394E' },
  { id: 'forest-dark', name: 'Forest Dark', background: '#343B35', text: '#F0EEE5' },
  { id: 'midnight', name: 'Midnight', background: '#292A2D', text: '#E8E7E2' },
];

/** Kitabın kendi teması, yoksa genel tema; silinmiş bir temaya işaret eden kayıt yok sayılır. */
export function resolveTheme(themes: ReadingTheme[], bookTheme: string | null, defaultTheme: string): ReadingTheme {
  const find = (id: string | null) => themes.find((t) => t.id === id);
  return find(bookTheme) ?? find(defaultTheme) ?? READING_THEMES[0];
}

export type Rgb = [number, number, number];

/** "#abc", "abc123" veya "#ABC123" → "#ABC123"; geçersizse null. */
export function parseHex(input: string): string | null {
  const digits = input.trim().replace(/^#/, '');
  if (!/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(digits)) return null;
  const full = digits.length === 3 ? [...digits].map((d) => d + d).join('') : digits;
  return `#${full.toUpperCase()}`;
}

/** 0–1 aralığında kırmızı, yeşil, mavi. */
export const toRgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb;

const toHex = (rgb: number[]) =>
  `#${rgb.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('').toUpperCase()}`;

/** `amount` 0 ise `from`, 1 ise `to`. */
export const mix = (from: string, to: string, amount: number) => {
  const end = toRgb(to);
  return toHex(toRgb(from).map((v, i) => v + (end[i] - v) * amount));
};

export const luma = ([r, g, b]: Rgb) => 0.299 * r + 0.587 * g + 0.114 * b;

/** WCAG karşıtlık oranı, 1–21. */
export function contrast(a: string, b: string): number {
  const light = (hex: string) => {
    const [r, g, bl] = toRgb(hex).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [light(a), light(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** 4,5 rahat okuma, 3 kabul edilebilir en düşük sınır. */
export const readability = (colors: ReadingColors): 'good' | 'weak' | 'poor' => {
  const ratio = contrast(colors.background, colors.text);
  return ratio >= 4.5 ? 'good' : ratio >= 3 ? 'weak' : 'poor';
};

export const isDarkTheme = (colors: ReadingColors) => luma(toRgb(colors.background)) < luma(toRgb(colors.text));

/** Sayfanın arkasındaki masa rengi: sayfadan biraz koyu. */
export const frameColor = (colors: ReadingColors) => mix(colors.background, '#000000', isDarkTheme(colors) ? 0.32 : 0.075);
