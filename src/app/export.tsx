import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '../components/common/Button';
import { Card } from '../components/common/Card';
import { Chip } from '../components/common/Chip';
import { ProCard } from '../components/pro/ProCard';
import { usePro } from '../features/pro/ProProvider';
import { Text } from '../components/common/Text';
import { useDatabase } from '../features/library/DatabaseContext';
import { useLibrary } from '../features/library/LibraryProvider';
import { useResponsive } from '../hooks/useResponsive';
import { collectExport, EXPORT_KINDS, type ExportKind } from '../services/export/exportData';
import { exportFile } from '../services/export/exportFile';
import type { ShareType } from '../services/storage/share';
import { spacing } from '../theme/tokens';

const FORMATS: { key: ShareType; label: string; detail: string }[] = [
  { key: 'pdf', label: 'PDF', detail: 'Okumak ve yazdırmak için. Latin ve Kiril dışındaki harfler (ör. Arapça, emoji) kutu olarak görünür.' },
  { key: 'md', label: 'Markdown', detail: 'Notion, Obsidian gibi not uygulamaları için.' },
  { key: 'txt', label: 'TXT', detail: 'Her yerde açılan düz metin.' },
  { key: 'json', label: 'JSON', detail: 'Başka programların okuması için ham kayıtlar.' },
];

/** `bookId` yoksa bütün kitaplık; `kind` verilirse yalnızca o tür seçili açılır. */
export default function ExportScreen() {
  const { bookId, kind } = useLocalSearchParams<{ bookId?: string; kind?: ExportKind }>();
  const db = useDatabase();
  const { books } = useLibrary();
  const { padding } = useResponsive();
  const { pro } = usePro();
  const book = books.find((b) => b.id === bookId);
  const [whole, setWhole] = useState(!book);
  const [kinds, setKinds] = useState<ReadonlySet<ExportKind>>(new Set(kind ? [kind] : EXPORT_KINDS.map((k) => k.key)));
  const [format, setFormat] = useState<ShareType>(pro ? 'pdf' : 'txt');
  const [busy, setBusy] = useState(false);

  const toggle = (key: ExportKind) => {
    const next = new Set(kinds);
    if (!next.delete(key)) next.add(key);
    setKinds(next);
  };
  const run = async () => {
    setBusy(true);
    try {
      const data = await collectExport(db, whole ? null : book!.id);
      await exportFile(whole ? 'Okuraf kitaplığım' : `${book!.title} notları`, format, data, kinds);
    } catch (error) {
      Alert.alert('Dışa aktarılamadı', error instanceof Error ? error.message : 'Lütfen tekrar deneyin.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[styles.content, { padding, paddingBottom: spacing.xxl * 2 }]}>
      {book && (
        <Card style={styles.block}>
          <Text variant="heading">Kapsam</Text>
          <View style={styles.row}>
            <Chip label={book.title} selected={!whole} onPress={() => setWhole(false)} />
            <Chip label={`Bütün kitaplık (${books.length})`} selected={whole} onPress={() => setWhole(true)} />
          </View>
        </Card>
      )}
      <Card style={styles.block}>
        <Text variant="heading">Neler yazılsın?</Text>
        <View style={styles.row}>
          {EXPORT_KINDS.map(({ key, title }) => (
            <Chip key={key} label={title} selected={kinds.has(key)} onPress={() => toggle(key)} />
          ))}
        </View>
      </Card>
      <Card style={styles.block}>
        <Text variant="heading">Biçim</Text>
        <View style={styles.row}>
          {FORMATS.map(({ key, label }) => (
            <Chip key={key} label={label} selected={format === key} onPress={() => setFormat(key)} />
          ))}
        </View>
        <Text variant="caption" tone="secondary">
          {FORMATS.find((f) => f.key === format)!.detail}
        </Text>
      </Card>
      {pro || format === 'txt' ? (
        <Button label={busy ? 'Hazırlanıyor…' : 'Dosyayı oluştur ve paylaş'} icon="share-outline" disabled={busy || !kinds.size || !books.length} onPress={run} />
      ) : (
        <ProCard title="Bu biçim Pro'da" message="PDF, Markdown ve JSON Pro ile açılır. Kayıtlarını TXT olarak ücretsiz alabilirsin." />
      )}
      <Text variant="caption" tone="secondary">
        Kitap dosyaları bu çıktıya girmez. Kitaplarla birlikte tam yedek için Ayarlar › Yedekleme bölümünü kullan.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', gap: spacing.lg },
  block: { gap: spacing.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
