import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { SectionList, StyleSheet } from 'react-native';

import { EmptyState } from '../components/common/EmptyState';
import { Text } from '../components/common/Text';
import { ActivityRow } from '../components/history/ActivityRow';
import { groupByDay } from '../features/history/groupByDay';
import { useActivities } from '../features/history/useActivities';
import { useLibrary } from '../features/library/LibraryProvider';
import { useResponsive } from '../hooks/useResponsive';
import { useTheme } from '../theme/ThemeProvider';
import { spacing } from '../theme/tokens';

const PAGE = 100;

/** Okuma geçmişi: bir kitabın ya da bütün kitapların etkinlikleri, gün gün. */
export default function History() {
  const { bookId } = useLocalSearchParams<{ bookId?: string }>();
  const { books } = useLibrary();
  const { colors } = useTheme();
  const { padding } = useResponsive();
  const [limit, setLimit] = useState(PAGE);
  const items = useActivities(bookId ?? null, limit);
  const sections = useMemo(() => groupByDay(items ?? [], Date.now()), [items]);
  const titles = useMemo(() => new Map(books.map((b) => [b.id, b.title])), [books]);
  if (items?.length === 0) return <EmptyState icon="time-outline" title="Henüz geçmiş yok" message="Kitap ekledikçe, okudukça ve not aldıkça burada tarih sırasıyla görünür." />;
  return (
    <SectionList
      sections={sections}
      keyExtractor={(item) => item.id}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={[styles.content, { padding, paddingBottom: spacing.xxl * 2 }]}
      onEndReached={() => items?.length === limit && setLimit(limit + PAGE)}
      renderSectionHeader={({ section }) => (
        <Text variant="heading" style={[styles.day, { backgroundColor: colors.background }]}>
          {section.title}
        </Text>
      )}
      renderItem={({ item }) => <ActivityRow time activity={item} title={bookId ? undefined : titles.get(item.bookId)} />}
    />
  );
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: 640, alignSelf: 'center' },
  day: { paddingTop: spacing.lg, paddingBottom: spacing.xs },
});
