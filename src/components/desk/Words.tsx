import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { filterWords, wordCategories, type WordFilter } from '../../features/desk/desk';
import { useOpenPage } from '../../features/desk/useOpenPage';
import { useChapterNames, useRecords } from '../../features/desk/useRecords';
import { useLibrary } from '../../features/library/LibraryProvider';
import { spacing } from '../../theme/tokens';
import type { Word } from '../../types/models';
import { Button } from '../common/Button';
import { Chip } from '../common/Chip';
import { Text } from '../common/Text';
import { WordForm } from './forms';
import { RecordCard, RecordList, SearchField } from './RecordList';
import { WordCards } from './WordCards';

/** Bir kitabın ya da (`bookId` null) bütün kitapların kelime defteri. */
export function Words({ bookId }: { bookId: string | null }) {
  const { books } = useLibrary();
  const store = useRecords('words', bookId);
  const chapterName = useChapterNames(bookId);
  const open = useOpenPage();
  const [filter, setFilter] = useState<WordFilter>({ query: '', favorites: false, category: null, bookId: null, sort: 'alphabet' });
  const change = (changes: Partial<WordFilter>) => setFilter({ ...filter, ...changes });
  const [editing, setEditing] = useState<Word | 'new' | null>(null);
  const [cards, setCards] = useState(false);
  const entry = editing === 'new' ? undefined : (editing ?? undefined);
  const bookOf = (id: string | undefined) => books.find((b) => b.id === id);
  const target = bookOf(entry?.bookId ?? bookId ?? undefined);
  const all = store.items ?? [];
  const categories = wordCategories(all);
  const shown = filterWords(all, filter);
  const withWords = books.filter((b) => all.some((w) => w.bookId === b.id));

  return (
    <>
      <RecordList
        items={store.items && shown}
        empty={all.length ? 'Seçimine uyan kelime yok.' : 'Henüz kelime yok. Okurken bir kelimeyi basılı tutup seç, sonra “Kelime”ye dokun.'}
        header={
          <>
            {bookId && <Button label="Yeni kelime" icon="add" variant="secondary" onPress={() => setEditing('new')} />}
            {all.length > 0 && (
              <>
                <SearchField label="Kelimelerde ara" value={filter.query} onChange={(query) => change({ query })} />
                <View style={styles.row}>
                  <Chip label="A–Z" selected={filter.sort === 'alphabet'} onPress={() => change({ sort: 'alphabet' })} />
                  <Chip label="En yeni" selected={filter.sort === 'recent'} onPress={() => change({ sort: 'recent' })} />
                  <Chip label="Favoriler" selected={filter.favorites} onPress={() => change({ favorites: !filter.favorites })} />
                </View>
                {categories.length > 0 && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scroll}>
                    <Chip label="Bütün kategoriler" selected={filter.category === null} onPress={() => change({ category: null })} />
                    {categories.map((c) => (
                      <Chip key={c} label={c} selected={filter.category === c} onPress={() => change({ category: c })} />
                    ))}
                  </ScrollView>
                )}
                {!bookId && withWords.length > 1 && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scroll}>
                    <Chip label="Bütün kitaplar" selected={filter.bookId === null} onPress={() => change({ bookId: null })} />
                    {withWords.map((b) => (
                      <Chip key={b.id} label={b.title} selected={filter.bookId === b.id} onPress={() => change({ bookId: b.id })} />
                    ))}
                  </ScrollView>
                )}
                {shown.length > 0 && <Button label={`Kartlarla çalış · ${shown.length} kelime`} icon="albums-outline" onPress={() => setCards(true)} />}
              </>
            )}
          </>
        }
        renderItem={(item) => (
          <RecordCard
            place={[!bookId && bookOf(item.bookId)?.title, `Sayfa ${item.pageNumber}`, chapterName(item.bookId, item.pageNumber)].filter(Boolean).join(' · ')}
            favorite={{ value: item.isFavorite, onToggle: () => store.update(item, { isFavorite: !item.isFavorite }) }}
            onOpen={() => open(item.bookId, item.pageNumber)}
            onEdit={() => setEditing(item)}>
            <Text variant="title">{item.word}</Text>
            <Text tone={item.meaning ? 'primary' : 'secondary'}>{item.meaning || 'Anlamı henüz yazılmadı.'}</Text>
            {!!item.example && (
              <Text variant="caption" tone="secondary">
                “{item.example}”
              </Text>
            )}
            {!!item.comment && <Text variant="caption">{item.comment}</Text>}
            {!!item.category && (
              <Text variant="small" tone="secondary">
                {item.category}
              </Text>
            )}
          </RecordCard>
        )}
      />
      {cards && <WordCards words={shown} onClose={() => setCards(false)} />}
      {editing && target && (
        <WordForm
          entry={entry}
          page={target.lastReadPage}
          pageCount={target.pageCount}
          categories={categories}
          onSave={(input) => (entry ? store.update(entry, input) : store.add(target.id, input))}
          onDelete={entry && (() => store.remove(entry.id))}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  scroll: { gap: spacing.sm },
});
