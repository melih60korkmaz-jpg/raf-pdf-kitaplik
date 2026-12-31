import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { EmptyState } from '../../../components/common/EmptyState';
import { Journal } from '../../../components/desk/Journal';
import { Notes } from '../../../components/desk/Notes';
import { Quotes } from '../../../components/desk/Quotes';
import { Review } from '../../../components/desk/Review';
import { Summaries } from '../../../components/desk/Summaries';
import { Words } from '../../../components/desk/Words';
import { ChaptersPanel } from '../../../components/reader/ChaptersPanel';
import { MarksList } from '../../../components/reader/MarksList';
import { useMarks } from '../../../features/bookmarks/useMarks';
import { chapterAt } from '../../../features/chapters/chapters';
import { useChapters } from '../../../features/chapters/useChapters';
import { DESK_SECTIONS, type DeskSection } from '../../../features/desk/sections';
import { useOpenPage } from '../../../features/desk/useOpenPage';
import { useLibrary } from '../../../features/library/LibraryProvider';
import { useResponsive } from '../../../hooks/useResponsive';
import { spacing } from '../../../theme/tokens';
import type { Book } from '../../../types/models';

export default function DeskSectionRoute() {
  const { bookId, section } = useLocalSearchParams<{ bookId: string; section: DeskSection }>();
  const book = useLibrary().books.find((b) => b.id === bookId);
  const title = DESK_SECTIONS.find((s) => s.key === section)?.title;
  if (!book || !title) return <EmptyState icon="alert-circle-outline" title="Sayfa bulunamadı" message="Bu kitap silinmiş olabilir." />;
  const content: Record<DeskSection, () => ReactNode> = {
    summaries: () => <Summaries book={book} />,
    notes: () => <Notes book={book} />,
    quotes: () => <Quotes bookId={book.id} />,
    chapters: () => <Chapters book={book} />,
    words: () => <Words bookId={book.id} />,
    journal: () => <Journal book={book} />,
    review: () => <Review book={book} />,
    bookmarks: () => <Marks book={book} tab="bookmarks" />,
    highlights: () => <Marks book={book} tab="highlights" />,
  };
  return (
    <>
      <Stack.Screen options={{ title }} />
      {content[section]()}
    </>
  );
}

function Chapters({ book }: { book: Book }) {
  const store = useChapters(book.id, book.pageCount ?? 0);
  useFocusEffect(useCallback(() => void store.reload().catch(() => {}), [store.reload]));
  const { padding } = useResponsive();
  const open = useOpenPage();
  return (
    <View style={[styles.fill, { padding }]}>
      <ChaptersPanel
        store={store}
        page={book.lastReadPage}
        pageCount={book.pageCount ?? 0}
        progress={book.progress}
        current={chapterAt(store.chapters, book.lastReadPage)}
        onOpenPage={(page) => open(book.id, page)}
      />
    </View>
  );
}

function Marks({ book, tab }: { book: Book; tab: 'bookmarks' | 'highlights' }) {
  const store = useMarks(book.id);
  useFocusEffect(useCallback(() => void store.reload().catch(() => {}), [store.reload]));
  const { padding } = useResponsive();
  const open = useOpenPage();
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[styles.content, { padding, paddingBottom: spacing.xxl * 2 }]}>
      <MarksList store={store} pageCount={book.pageCount} only={tab} onOpenPage={(page) => open(book.id, page)} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, width: '100%', maxWidth: 720, alignSelf: 'center' },
  content: { width: '100%', maxWidth: 720, alignSelf: 'center' },
});
