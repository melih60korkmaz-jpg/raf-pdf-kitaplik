import { StyleSheet, View } from 'react-native';

import { useLibrary } from '../../features/library/LibraryProvider';
import { formatDuration } from '../../features/statistics/reading';
import { spacing } from '../../theme/tokens';
import type { Book } from '../../types/models';
import { formatDate, formatTime } from '../../utils/format';
import { Card } from '../common/Card';
import { Text } from '../common/Text';
import { RecordList } from './RecordList';

/** Kitabın ölçülmüş okuma oturumları, yeniden eskiye. */
export function Journal({ book }: { book: Book }) {
  const sessions = useLibrary().sessions.filter((s) => s.bookId === book.id).reverse();
  const total = sessions.reduce((sum, s) => sum + s.duration, 0);
  return (
    <RecordList
      items={sessions}
      empty="Henüz okuma oturumu yok. 10 saniyeden uzun okumalar kendiliğinden buraya yazılır."
      header={
        sessions.length > 0 && (
          <Text tone="secondary">
            {sessions.length} oturumda {formatDuration(total)}
          </Text>
        )
      }
      renderItem={(s) => (
        <Card style={styles.row}>
          <View style={styles.flex}>
            <Text variant="heading">{formatDate(s.startedAt)}</Text>
            <Text variant="caption" tone="secondary">
              {formatTime(s.startedAt)}–{formatTime(s.endedAt)}
            </Text>
          </View>
          <View style={styles.right}>
            <Text>{s.duration < 60 ? `${s.duration} sn` : formatDuration(s.duration)}</Text>
            <Text variant="caption" tone="secondary">
              {s.pagesRead} sayfa
            </Text>
          </View>
        </Card>
      )}
    />
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
  right: { alignItems: 'flex-end' },
});
