/** Uygulamayla gelen okuma yazı tipleri (SIL OFL); Türkçe harfler latin-ext parçasındadır. */
import literata from './fonts/literata-latin-400-normal.woff2';
import literataBold from './fonts/literata-latin-700-normal.woff2';
import literataExt from './fonts/literata-latin-ext-400-normal.woff2';
import literataExtBold from './fonts/literata-latin-ext-700-normal.woff2';
import lora from './fonts/lora-latin-400-normal.woff2';
import loraBold from './fonts/lora-latin-700-normal.woff2';
import loraExt from './fonts/lora-latin-ext-400-normal.woff2';
import loraExtBold from './fonts/lora-latin-ext-700-normal.woff2';
import type { TextFont } from '../protocol.ts';

const EXTENDED = 'U+100-24F, U+1E00-1EFF, U+20A0-20C0';

const face = (family: string, weight: number, base: string, extended: string) =>
  [
    [base, ''],
    [extended, `unicode-range: ${EXTENDED};`],
  ]
    .map(([source, range]) => `@font-face { font-family: '${family}'; font-weight: ${weight}; src: url(${source}) format('woff2'); ${range} }`)
    .join('\n');

export const FONT_FACES = [
  face('Lora', 400, lora, loraExt),
  face('Lora', 700, loraBold, loraExtBold),
  face('Literata', 400, literata, literataExt),
  face('Literata', 700, literataBold, literataExtBold),
].join('\n');

export const FONT_STACKS: Record<TextFont, string> = {
  georgia: "Georgia, 'Times New Roman', serif",
  serif: "ui-serif, 'New York', Georgia, serif",
  sans: '-apple-system, system-ui, Roboto, sans-serif',
  lora: 'Lora, serif',
  literata: 'Literata, serif',
};

/** Paketteki yazı tipi ölçü alınmadan önce yüklenmiş olmalı; yoksa satırlar sonradan kayar. */
export async function loadFont(font: TextFont): Promise<void> {
  if (font !== 'lora' && font !== 'literata') return;
  await Promise.all([400, 700].map((weight) => document.fonts.load(`${weight} 16px ${font}`, 'Aağış'))).catch(() => {});
}
