import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { searchQuotes } from '../../features/desk/desk';
import { useOpenPage } from '../../features/desk/useOpenPage';
import { useChapterNames, useRecords } from '../../features/desk/useRecords';
import { useLibrary } from '../../features/library/LibraryProvider';
import { spacing } from '../../theme/tokens';
import type { Quote } from '../../types/models';
import { formatDate } from '../../utils/format';
import { Button } from '../common/Button';
import { Chip } from '../common/Chip';
import { Text } from '../common/Text';
import { QuoteForm } from './forms';
import { RecordCard, RecordList, SearchField } from './RecordList';

/** Bir kitabın ya da (`bookId` null) bütün kitapların alıntıları. */
export function Quotes({ bookId }: { bookId: string | null }) {
  const { books } = useLibrary();
  const store = useRecords('quotes', bookId);
  const chapterName = useChapterNames(bookId);
  const open = useOpenPage();
  const [query, setQuery] = useState('');
  const [favorites, setFavorites] = useState(false);
  const [editing, setEditing] = useState<Quote | 'new' | null>(null);
  const quote = editing === 'new' ? undefined : (editing ?? undefined);
  const bookOf = (id: string | undefined) => books.find((b) => b.id === id);
  const target = bookOf(quote?.bookId ?? bookId ?? undefined);
  const all = store.items ?? [];

  return (
    <>
      <RecordList
        items={store.items && searchQuotes(store.items, query, favorites)}
        empty={all.length ? 'Aramana uyan alıntı yok.' : 'Henüz alıntı yok. Okurken metni basılı tutup seç, sonra “Alıntı”ya dokun.'}
        header={
          <>
            {bookId && <Button label="Yeni alıntı" icon="add" variant="secondary" onPress={() => setEditing('new')} />}
            {all.length > 0 && (
              <>
                <SearchField label="Alıntılarda ara" value={query} onChange={setQuery} />
                <View style={styles.row}>
                  <Chip label={`Tümü ${all.length}`} selected={!favorites} onPress={() => setFavorites(false)} />
                  <Chip label={`Favoriler ${all.filter((q) => q.isFavorite).length}`} selected={favorites} onPress={() => setFavorites(true)} />
                </View>
              </>
            )}
          </>
        }
        renderItem={(item) => (
          <RecordCard
            color={item.color}
            place={[!bookId && bookOf(item.bookId)?.title, `Sayfa ${item.pageNumber}`, chapterName(item.bookId, item.pageNumber)].filter(Boolean).join(' · ')}
            favorite={{ value: item.isFavorite, onToggle: () => store.update(item, { isFavorite: !item.isFavorite }) }}
            onOpen={() => open(item.bookId, item.pageNumber)}
            onEdit={() => setEditing(item)}>
            <Text variant="title" style={styles.quote}>
              “{item.text}”
            </Text>
            {!!item.comment && <Text tone="secondary">{item.comment}</Text>}
            <Text variant="small" tone="secondary">
              {formatDate(item.createdAt)}
            </Text>
          </RecordCard>
        )}
      />
      {editing && target && (
        <QuoteForm
          quote={quote}
          page={target.lastReadPage}
          pageCount={target.pageCount}
          onSave={(input) => (quote ? store.update(quote, input) : store.add(target.id, input))}
          onDelete={quote && (() => store.remove(quote.id))}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm },
  quote: { fontSize: 18, lineHeight: 27, fontWeight: '400', fontStyle: 'italic' },
});
