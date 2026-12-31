import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { useMarks } from '../../features/bookmarks/useMarks';
import { searchNotes } from '../../features/desk/desk';
import { useOpenPage } from '../../features/desk/useOpenPage';
import { useChapterNames } from '../../features/desk/useRecords';
import type { Book, Note } from '../../types/models';
import { formatDate } from '../../utils/format';
import { Button } from '../common/Button';
import { Text } from '../common/Text';
import { NoteForm } from './forms';
import { RecordCard, RecordList, SearchField } from './RecordList';

export function Notes({ book }: { book: Book }) {
  const store = useMarks(book.id);
  useFocusEffect(useCallback(() => void store.reload().catch(() => {}), [store.reload]));
  const chapterName = useChapterNames(book.id);
  const open = useOpenPage();
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Note | 'new' | null>(null);
  const note = editing === 'new' ? undefined : (editing ?? undefined);

  return (
    <>
      <RecordList
        items={searchNotes(store.notes, query)}
        empty={query ? 'Aramana uyan not yok.' : 'Henüz not yok. Buradan ya da okurken metin seçerek ekleyebilirsin.'}
        header={
          <>
            <Button label="Yeni not" icon="add" variant="secondary" onPress={() => setEditing('new')} />
            {store.notes.length > 0 && <SearchField label="Notlarda ara" value={query} onChange={setQuery} />}
          </>
        }
        renderItem={(item) => (
          <RecordCard
            color={item.color}
            place={[`Sayfa ${item.pageNumber}`, chapterName(book.id, item.pageNumber)].filter(Boolean).join(' · ')}
            onOpen={() => open(book.id, item.pageNumber)}
            onEdit={() => setEditing(item)}>
            {!!item.title && <Text variant="heading">{item.title}</Text>}
            <Text>{item.content}</Text>
            {item.selectedText && (
              <Text variant="caption" tone="secondary" numberOfLines={3}>
                “{item.selectedText}”
              </Text>
            )}
            <Text variant="small" tone="secondary">
              {formatDate(item.createdAt)}
              {item.updatedAt - item.createdAt > 60_000 ? ` · düzenlendi: ${formatDate(item.updatedAt)}` : ''}
            </Text>
          </RecordCard>
        )}
      />
      {editing && (
        <NoteForm
          note={note}
          page={book.lastReadPage}
          pageCount={book.pageCount}
          onSave={(input) => (note ? store.updateNote(note.id, input) : store.addNote(input, null))}
          onDelete={note && (() => store.remove('note', note.id))}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
