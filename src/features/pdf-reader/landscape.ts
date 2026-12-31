import type { TextLayout } from '../../services/pdf/protocol.ts';
import type { Settings } from '../../types/models.ts';

/** Kısa kenarı bundan küçük ekran telefondur; tablet yatayken zaten rahat bir kitap sayfası genişliğindedir. */
const PHONE = 600;
/** Bir satırda en çok yaklaşık 75 harf. */
const MEASURE = 34;

interface Size {
  width: number;
  height: number;
}

export const isPhone = ({ width, height }: Size) => Math.min(width, height) < PHONE;
export const isSideways = (screen: Size) => screen.width > screen.height && isPhone(screen);

/** page: kitabın kendi sayfası, kenarları kırpılmış; text: metni ekrana göre yeniden dizilmiş. */
export type LandscapeView = Exclude<Settings['landscapeView'], 'double'>;

/**
 * Telefon yatayken hangi okuma görünümü açık; çift sayfa seçiliyse veya telefon dikse null.
 * `choice` okurken elle yapılan seçimdir ve ayarı geçersiz kılar. Metni olmayan kitapta sayfa gösterilir.
 */
export function landscapeReading(screen: Size, preferred: Settings['landscapeView'], choice: LandscapeView | null, hasText: boolean): LandscapeView | null {
  if (!isSideways(screen)) return null;
  const view = choice ?? preferred;
  if (view === 'double') return null;
  return view === 'text' && !hasText ? 'page' : view;
}

type Typography = Pick<Settings, 'textFont' | 'textAlign' | 'letterSpacing' | 'textSize' | 'lineHeight' | 'paragraphGap' | 'textMargin' | 'textWidth'>;

/** Yatayda yazı ekranın yüksekliğine göre biraz ölçeklenir ve satır uzunluğu sınırlanır. */
export function textLayout(settings: Typography, screen: Size, landscape: boolean): TextLayout {
  const scale = landscape ? Math.min(1.12, Math.max(0.9, Math.min(screen.width, screen.height) / 390)) : 1;
  return {
    font: settings.textFont,
    align: settings.textAlign,
    letterSpacing: settings.letterSpacing,
    size: Math.round(settings.textSize * scale * 2) / 2,
    lineHeight: settings.lineHeight,
    paragraphGap: settings.paragraphGap,
    margin: settings.textMargin,
    width: settings.textWidth,
    ...(landscape && { measure: MEASURE }),
  };
}
