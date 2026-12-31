import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { BookCover } from '../../../components/book/BookCover';
import { Card } from '../../../components/common/Card';
import { EmptyState } from '../../../components/common/EmptyState';
import { ProgressBar } from '../../../components/common/Progress';
import { Text } from '../../../components/common/Text';
import { deskCounts, type DeskCounts } from '../../../database/repositories/deskRepository';
import { DESK_SECTIONS } from '../../../features/desk/sections';
import { useDatabase } from '../../../features/library/DatabaseContext';
import { useLibrary } from '../../../features/library/LibraryProvider';
import { percent } from '../../../features/pdf-reader/scrub';
import { useResponsive } from '../../../hooks/useResponsive';
import { useTheme } from '../../../theme/ThemeProvider';
import { spacing } from '../../../theme/tokens';

/** Kitap Masası: tek bir kitabın bütün çalışma kayıtları. */
export default function Desk() {
  const { bookId, inReader } = useLocalSearchParams<{ bookId: string; inReader?: string }>();
  const book = useLibrary().books.find((b) => b.id === bookId);
  const db = useDatabase();
  const { colors } = useTheme();
  const { padding } = useResponsive();
  const [counts, setCounts] = useState<DeskCounts | null>(null);
  useFocusEffect(useCallback(() => void deskCounts(db, bookId).then(setCounts, () => {}), [db, bookId]));
  if (!book) return <EmptyState icon="alert-circle-outline" title="Kitap bulunamadı" message="Bu kitap silinmiş olabilir." />;

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[styles.content, { padding, paddingBottom: spacing.xxl * 2 }]}>
      <View style={styles.book}>
        <BookCover book={book} width={64} />
        <View style={styles.info}>
          <Text variant="title" numberOfLines={2}>
            {book.title}
          </Text>
          <Text variant="caption" tone="secondary" numberOfLines={1}>
            {book.author}
          </Text>
          <ProgressBar value={book.progress} />
          <Text variant="small" tone="secondary">
            Sayfa {book.lastReadPage}
            {book.pageCount ? ` / ${book.pageCount}` : ''} · {percent(book.progress)}
          </Text>
        </View>
      </View>
      <Card style={styles.list}>
        {DESK_SECTIONS.map(({ key, title, icon, detail }, i) => (
          <Pressable
            key={key}
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/desk/[bookId]/[section]', params: { bookId, section: key, ...(inReader && { inReader }) } })}
            style={({ pressed }) => [styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.divider }, pressed && styles.pressed]}>
            <Ionicons name={icon} size={22} color={colors.accent} />
            <Text style={styles.flex}>{title}</Text>
            <Text variant="caption" tone="secondary">
              {counts ? detail(counts) : ''}
            </Text>
            <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} />
          </Pressable>
        ))}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', gap: spacing.xl },
  book: { flexDirection: 'row', gap: spacing.lg, alignItems: 'center' },
  info: { flex: 1, gap: spacing.xs },
  list: { paddingVertical: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 54 },
  pressed: { opacity: 0.6 },
});
