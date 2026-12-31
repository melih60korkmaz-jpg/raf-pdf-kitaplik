import type { HighlightColor } from '../types/models.ts';

/** Vurgu, not ve alıntı renk etiketleri. */
export const HIGHLIGHT_COLORS: Record<HighlightColor, string> = { yellow: '#FFDD33', green: '#74D680', blue: '#6EB4FF', pink: '#FF80B4' };
export const COLOR_NAMES: Record<HighlightColor, string> = { yellow: 'Sarı', green: 'Yeşil', blue: 'Mavi', pink: 'Pembe' };
export const COLORS = Object.keys(HIGHLIGHT_COLORS) as HighlightColor[];
