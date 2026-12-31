import type Ionicons from '@expo/vector-icons/Ionicons';

import type { DeskCounts } from '../../database/repositories/deskRepository';

export type DeskSection = 'summaries' | 'notes' | 'quotes' | 'chapters' | 'words' | 'journal' | 'review' | 'bookmarks' | 'highlights';

export const DESK_SECTIONS: { key: DeskSection; title: string; icon: keyof typeof Ionicons.glyphMap; detail: (counts: DeskCounts) => string }[] = [
  { key: 'summaries', title: 'Kitap özeti', icon: 'document-text-outline', detail: (c) => String(c.summaries) },
  { key: 'notes', title: 'Notlar', icon: 'create-outline', detail: (c) => String(c.notes) },
  { key: 'quotes', title: 'Alıntılar', icon: 'chatbox-ellipses-outline', detail: (c) => String(c.quotes) },
  { key: 'chapters', title: 'Bölümler', icon: 'list-outline', detail: (c) => String(c.chapters) },
  { key: 'words', title: 'Kelime defteri', icon: 'language-outline', detail: (c) => String(c.words) },
  { key: 'journal', title: 'Okuma günlüğü', icon: 'calendar-outline', detail: (c) => `${c.sessions} oturum` },
  { key: 'review', title: 'Değerlendirme', icon: 'star-outline', detail: (c) => (c.rating ? '★'.repeat(c.rating) : 'Henüz yok') },
  { key: 'bookmarks', title: 'Yer imleri', icon: 'bookmark-outline', detail: (c) => String(c.bookmarks) },
  { key: 'highlights', title: 'Vurgulamalar', icon: 'color-wand-outline', detail: (c) => String(c.highlights) },
];
