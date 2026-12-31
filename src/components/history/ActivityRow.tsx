import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import type { DeskSection } from '../../features/desk/sections';
import { useTheme } from '../../theme/ThemeProvider';
import { spacing } from '../../theme/tokens';
import type { Activity, ActivityType } from '../../types/models';
import { formatDate, formatTime } from '../../utils/format';
import { Text } from '../common/Text';

/** `section`: dokununca açılan Kitap Masası bölümü; yoksa PDF sayfası, sayfa da yoksa kitap açılır. */
const TYPES: Record<ActivityType, { icon: keyof typeof Ionicons.glyphMap; label: string; section?: DeskSection }> = {
  added: { icon: 'add-circle-outline', label: 'Kitaplığa eklendi' },
  started: { icon: 'book-outline', label: 'Okumaya başlandı' },
  completed: { icon: 'checkmark-circle-outline', label: 'Kitap tamamlandı' },
  chapter: { icon: 'list-outline', label: 'Bölüm işaretlendi' },
  chapters: { icon: 'list-outline', label: 'Bölümler PDF’ten alındı', section: 'chapters' },
  note: { icon: 'create-outline', label: 'Not oluşturuldu', section: 'notes' },
  quote: { icon: 'chatbox-ellipses-outline', label: 'Alıntı kaydedildi', section: 'quotes' },
  bookmark: { icon: 'bookmark-outline', label: 'Yer imi eklendi' },
  highlight: { icon: 'color-wand-outline', label: 'Metin vurgulandı' },
  word: { icon: 'language-outline', label: 'Kelime kaydedildi', section: 'words' },
  summary: { icon: 'document-text-outline', label: 'Özet yazıldı', section: 'summaries' },
  review: { icon: 'star-outline', label: 'Kitap değerlendirildi', section: 'review' },
};

const open = ({ type, bookId, pageNumber }: Activity) => {
  const { section } = TYPES[type];
  if (section) router.push({ pathname: '/desk/[bookId]/[section]', params: { bookId, section } });
  else if (pageNumber && type !== 'completed') router.push({ pathname: '/reader/[bookId]', params: { bookId, page: String(pageNumber) } });
  else router.navigate({ pathname: '/book/[bookId]', params: { bookId } });
};

/** `title`: kitap adı; tek kitabın geçmişinde verilmez. `time`: gün başlıkta olduğunda yalnızca saat yazılır. */
export function ActivityRow({ activity, title, time }: { activity: Activity; title?: string; time?: boolean }) {
  const { colors } = useTheme();
  const { icon, label } = TYPES[activity.type];
  return (
    <Pressable accessibilityRole="button" onPress={() => open(activity)} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Ionicons name={icon} size={20} color={colors.accent} />
      <View style={styles.flex}>
        <Text variant="caption">{label}</Text>
        {!!(title || activity.description) && (
          <Text variant="small" tone="secondary" numberOfLines={2}>
            {[title, activity.description].filter(Boolean).join(' · ')}
          </Text>
        )}
      </View>
      <Text variant="small" tone="secondary" style={styles.when}>
        {(time ? formatTime : formatDate)(activity.createdAt)}
        {activity.pageNumber ? `\nSayfa ${activity.pageNumber}` : ''}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48 },
  pressed: { opacity: 0.6 },
  when: { textAlign: 'right' },
});
