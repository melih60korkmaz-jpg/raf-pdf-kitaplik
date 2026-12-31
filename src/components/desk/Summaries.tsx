import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { summariesText } from '../../features/desk/desk';
import { reportError, useRecords } from '../../features/desk/useRecords';
import { shareText } from '../../services/storage/shareText';
import { spacing } from '../../theme/tokens';
import type { Book, Summary } from '../../types/models';
import { formatDate } from '../../utils/format';
import { Button } from '../common/Button';
import { Card } from '../common/Card';
import { Text } from '../common/Text';
import { EntrySheet } from './EntrySheet';
import { RecordList } from './RecordList';

export function Summaries({ book }: { book: Book }) {
  const store = useRecords('summaries', book.id);
  const [oldestFirst, setOldestFirst] = useState(false);
  const [editing, setEditing] = useState<Summary | 'new' | null>(null);
  const summary = editing === 'new' ? undefined : (editing ?? undefined);
  const items = store.items && (oldestFirst ? [...store.items].reverse() : store.items);
  return (
    <>
      <RecordList
        items={items}
        empty="Henüz özet yok. Kitabın tamamı ya da tek bir bölümü için ayrı ayrı özet yazabilirsin."
        header={
          <>
            <Button label="Yeni özet" icon="add" variant="secondary" onPress={() => setEditing('new')} />
            {!!items?.length && (
              <Button
                label="Özetleri paylaş"
                icon="share-outline"
                variant="secondary"
                onPress={() => shareText(`${book.title} özet`, summariesText(book, items)).catch(reportError)}
              />
            )}
            {items && items.length > 1 && (
              <Button
                label={oldestFirst ? 'Sıra: eskiden yeniye' : 'Sıra: yeniden eskiye'}
                icon="swap-vertical"
                variant="secondary"
                onPress={() => setOldestFirst(!oldestFirst)}
              />
            )}
          </>
        }
        renderItem={(item) => (
          <Pressable accessibilityRole="button" onPress={() => setEditing(item)}>
            <Card style={styles.card}>
              <Text variant="title">{item.title}</Text>
              <Text variant="small" tone="secondary">
                {formatDate(item.createdAt)}
              </Text>
              <Text numberOfLines={12}>{item.content}</Text>
            </Card>
          </Pressable>
        )}
      />
      {editing && (
        <EntrySheet
          title={summary ? 'Özeti düzenle' : 'Yeni özet'}
          fields={[
            { key: 'title', label: 'Başlık', required: true },
            { key: 'content', label: 'Özet', multiline: true, required: true },
          ]}
          initial={{ title: summary?.title ?? '', content: summary?.content ?? '' }}
          onSubmit={(values) => (summary ? store.update(summary, values) : store.add(book.id, values))}
          onDelete={summary && (() => store.remove(summary.id))}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({ card: { gap: spacing.sm } });
