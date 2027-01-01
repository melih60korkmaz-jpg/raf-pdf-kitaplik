import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '../../components/common/Button';
import { Card } from '../../components/common/Card';
import { Chip } from '../../components/common/Chip';
import { ProgressBar } from '../../components/common/Progress';
import { Text } from '../../components/common/Text';
import { ReaderPreferences } from '../../components/reader/ReaderSettingsSheet';
import { useDatabase } from '../../features/library/DatabaseContext';
import { useLibrary } from '../../features/library/LibraryProvider';
import { usePro } from '../../features/pro/ProProvider';
import { useSettings } from '../../features/settings/SettingsProvider';
import { summarize } from '../../features/statistics/summary';
import { MAX_CONTENT_WIDTH, useResponsive } from '../../hooks/useResponsive';
import { createBackup, openBackup, type OpenedBackup } from '../../services/backup/backup';
import { availableDiskSpace } from '../../services/storage/bookFiles';
import { spacing } from '../../theme/tokens';
import { formatBytes, formatDate } from '../../utils/format';

export default function SettingsScreen() {
  const { books, reload } = useLibrary();
  const db = useDatabase();
  const { pro, onSale } = usePro();
  /** Süren yedek işinin ilerlemesi, 0–1. */
  const [progress, setProgress] = useState<number | null>(null);
  const busy = progress !== null;
  const { settings, updateSetting } = useSettings();
  const { padding } = useResponsive();
  const { total, totalBytes } = summarize(books);

  const run = async (task: () => Promise<void>) => {
    setProgress(0);
    try {
      await task();
    } catch (error) {
      Alert.alert('İşlem tamamlanamadı', error instanceof Error ? error.message : 'Lütfen tekrar deneyin.');
    } finally {
      setProgress(null);
    }
  };
  const titles = (list: string[]) => list.slice(0, 5).join(', ') + (list.length > 5 ? ` ve ${list.length - 5} kitap daha` : '');
  const backup = () =>
    run(async () => {
      const { books: count, missing } = await createBackup(db, setProgress);
      if (missing.length) {
        Alert.alert('Bazı kitaplar yedeklenmedi', `${count} kitap yedeklendi. PDF dosyası cihazda bulunamayan ${missing.length} kitap yedeğe girmedi: ${titles(missing)}. Notlarını "Dışa aktar" ile alabilirsin.`);
      }
    });
  const restoreFrom = (opened: OpenedBackup, merge: boolean) =>
    run(async () => {
      try {
        const { added, existing, damaged } = await opened.restore(merge, setProgress);
        const lines = [`${added} kitap eklendi.`];
        if (existing) lines.push(merge ? `${existing} kitap zaten vardı; eksik kayıtları eklendi.` : `${existing} kitap zaten vardı; dokunulmadı.`);
        if (damaged.length) lines.push(`${damaged.length} kitap yedekte bozuk veya eksik olduğu için eklenmedi: ${titles(damaged)}.`);
        Alert.alert(damaged.length ? 'Geri yükleme eksik tamamlandı' : 'Geri yükleme tamamlandı', lines.join('\n'));
      } finally {
        opened.close();
        await reload();
      }
    });
  const restore = () =>
    run(async () => {
      const opened = await openBackup(db);
      if (!opened) return;
      const { add, existing } = opened.plan;
      const copies = add.filter((item) => item.copy).length;
      const cancel = { text: 'Vazgeç', style: 'cancel' as const, onPress: opened.close };
      Alert.alert(
        `${formatDate(opened.manifest.createdAt)} yedeği`,
        [
          `${add.length} kitap eklenecek.`,
          copies ? `${copies} kitabın PDF'i cihazda sonradan değiştirilmiş; yedekteki hâli ayrı kitap olarak eklenecek.` : '',
          existing.length ? `${existing.length} kitap zaten var. Yedekteki not ve işaretlerden cihazda olmayanlar da eklenebilir; sonradan sildiklerin geri gelir.` : '',
          'Cihazdaki hiçbir kayıt silinmez veya değişmez.',
        ].filter(Boolean).join('\n'),
        existing.length
          ? [cancel, { text: 'Kayıtları da ekle', onPress: () => void restoreFrom(opened, true) }, { text: 'Yalnızca yeni kitaplar', onPress: () => void restoreFrom(opened, false) }]
          : [cancel, { text: 'Geri yükle', onPress: () => void restoreFrom(opened, false) }],
        { cancelable: false },
      );
    });

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding }}>
      <View style={styles.content}>
        {onSale && (
          <Card style={styles.block}>
            <Text variant="heading">Okuraf Pro</Text>
            <Text variant="caption" tone="secondary">
              {pro ? 'Pro açık. Teşekkürler!' : 'Sınırsız kitap, PDF araçları ve daha fazlası. Tek seferlik ödeme.'}
            </Text>
            <Button label={pro ? 'Ayrıntılar' : "Okuraf Pro'yu gör"} icon="sparkles-outline" variant={pro ? 'secondary' : 'primary'} onPress={() => router.push('/pro')} />
          </Card>
        )}
        <Card style={styles.block}>
          <Text variant="heading">Kitaplık görünümü</Text>
          <View style={styles.row}>
            <Chip label="Raf" selected={settings.libraryView === 'shelf'} onPress={() => updateSetting('libraryView', 'shelf')} />
            <Chip label="Sırtlar" selected={settings.libraryView === 'spines'} onPress={() => updateSetting('libraryView', 'spines')} />
            <Chip label="Izgara" selected={settings.libraryView === 'grid'} onPress={() => updateSetting('libraryView', 'grid')} />
            <Chip label="Liste" selected={settings.libraryView === 'list'} onPress={() => updateSetting('libraryView', 'list')} />
          </View>
        </Card>
        <Card style={styles.block}>
          <Text variant="heading">Okuma ayarları</Text>
          <ReaderPreferences />
        </Card>
        <Card style={styles.block}>
          <Text variant="heading">Sesli okuma</Text>
          <Text variant="caption" tone="secondary">
            Kitaplarını okuyacak sesi dinleyerek seç.
          </Text>
          <Button label="Okuma sesini seç" icon="mic-outline" variant="secondary" onPress={() => router.push('/voices')} />
        </Card>
        <Card style={styles.block}>
          <Text variant="heading">Yedekleme</Text>
          <Text variant="caption" tone="secondary">
            Kitap dosyaları, klasörler ve bütün kayıtların tek dosyada yedeklenir. Geri yüklerken dosyaların bozulup
            bozulmadığı denetlenir; mevcut kitaplığından hiçbir şey silinmez.
          </Text>
          <Button label={busy ? 'Çalışıyor…' : 'Yedek al'} icon="share-outline" disabled={busy || total === 0} onPress={backup} />
          <Button label="Yedekten geri yükle" icon="download-outline" variant="secondary" disabled={busy} onPress={restore} />
          {busy && <ProgressBar value={progress} />}
          <Button label="Notları ve kayıtları dışa aktar" icon="document-text-outline" variant="secondary" disabled={busy || total === 0} onPress={() => router.push('/export')} />
        </Card>
        <Card style={styles.block}>
          <Text variant="heading">Depolama</Text>
          <Info label={`${total} kitap`} value={formatBytes(totalBytes)} />
          <Info label="Cihazda boş alan" value={formatBytes(availableDiskSpace())} />
        </Card>
        <Card style={styles.block}>
          <Text variant="heading">Gizlilik politikası</Text>
          <Text variant="caption" tone="secondary">
            PDF dosyaların, kitap bilgilerin ve ayarların yalnızca bu cihazda saklanır. Uygulama bunları hiçbir
            sunucuya göndermez (ses sunucusuna bağlanırsan okunan cümleler dışında); hesap, reklam ve analiz aracı kullanmaz. Cihazının sistem yedeği (ör. iCloud)
            açıksa uygulama verileri o yedeğe dahil olabilir.
          </Text>
          <Text variant="caption" tone="secondary">
            Fotoğraflarına yalnızca sen profil fotoğrafı seçtiğinde erişilir. Sesli okuma varsayılan olarak cihazın kendi
            sesini kullanır. Ema telefonda çalışır. Ses sunucusu isteyen bir ses seçersen yalnızca okunan cümleler o sunucuya gönderilir; dosya ve kitap adı gitmez. Okuraf Pro ödemesini App Store alır; kart bilgin uygulamaya gelmez. Yedek dosyası yalnızca senin seçtiğin yere kaydedilir ve şifreli değildir. Kitabı veya
            uygulamayı silmek ilgili verileri de siler.
          </Text>
        </Card>
        <Card style={styles.block}>
          <Text variant="heading">Hakkında</Text>
          <Info label="Uygulama" value="Okuraf: PDF Kitap Okuyucu" />
          <Info label="Sürüm" value={Constants.expoConfig?.version ?? '—'} />
        </Card>
      </View>
    </ScrollView>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.info}>
      <Text variant="caption" tone="secondary">
        {label}
      </Text>
      <Text variant="caption">{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', gap: spacing.lg },
  block: { gap: spacing.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  info: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
});
