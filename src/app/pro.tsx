import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '../components/common/Button';
import { Card } from '../components/common/Card';
import { Text } from '../components/common/Text';
import { FREE_BOOKS } from '../features/pro/limits';
import { usePro } from '../features/pro/ProProvider';
import { buyPro, proPrice, restorePro, storeAvailable } from '../services/store/purchases';
import { useTheme } from '../theme/ThemeProvider';
import { spacing } from '../theme/tokens';

const FEATURES = [
  ['library-outline', 'Sınırsız kitap', `Ücretsiz sürümde ${FREE_BOOKS} kitap eklenebilir.`],
  ['construct-outline', 'PDF araçları', 'Sayfaları döndür, çıkar, sırala, birleştir ve böl.'],
  ['document-text-outline', 'PDF, Markdown ve JSON olarak dışa aktarma', 'TXT olarak dışa aktarma herkese açıktır.'],
  ['bar-chart-outline', 'Ayrıntılı istatistikler', '30 günlük, haftalık ve aylık grafikler ile okuma takvimi.'],
] as const;

/** Apple'ın bütün uygulamalar için geçerli standart kullanım koşulları. */
const TERMS = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/';

type Price = { state: 'loading' } | { state: 'ready'; price: string } | { state: 'missing' };

export default function ProScreen() {
  const { pro, refresh, unlock } = usePro();
  const { colors } = useTheme();
  const [price, setPrice] = useState<Price>({ state: 'loading' });
  const [busy, setBusy] = useState(false);

  const loadPrice = () => {
    setPrice({ state: 'loading' });
    proPrice().then(
      (value) => setPrice(value ? { state: 'ready', price: value } : { state: 'missing' }),
      () => setPrice({ state: 'missing' }),
    );
  };
  useEffect(() => {
    if (storeAvailable) loadPrice();
  }, []);

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    try {
      await task();
    } catch {
      Alert.alert('İşlem tamamlanamadı', 'App Store’a ulaşılamadı veya ödeme alınamadı. Bağlantını kontrol edip tekrar dene.');
    } finally {
      setBusy(false);
    }
  };
  const buy = () =>
    run(async () => {
      const result = await buyPro();
      if (result === 'pending') Alert.alert('Onay bekleniyor', 'Satın alma onaylandığında Pro kendiliğinden açılır.');
      if (result === 'bought') unlock();
      if (result === 'owned') await refresh();
    });
  const restore = () =>
    run(async () => {
      await restorePro();
      const owned = await refresh();
      Alert.alert(owned ? 'Okuraf Pro açıldı' : 'Satın alma bulunamadı', owned ? 'Satın alman geri yüklendi.' : 'Bu Apple hesabıyla alınmış bir Okuraf Pro yok.');
    });

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
      <View style={styles.intro}>
        <Ionicons name="sparkles" size={44} color={colors.accent} />
        <Text variant="title" style={styles.center}>
          {pro ? 'Okuraf Pro açık' : 'Okuraf Pro'}
        </Text>
        <Text tone="secondary" style={styles.center}>
          {pro ? 'Bütün özellikleri kullanabilirsin.' : 'Bir kez öde, hep kullan. Abonelik yok.'}
        </Text>
      </View>
      <Card style={styles.features}>
        {FEATURES.map(([icon, title, detail]) => (
          <View key={title} style={styles.feature}>
            <Ionicons name={icon} size={22} color={colors.accent} />
            <View style={styles.flex}>
              <Text>{title}</Text>
              <Text variant="caption" tone="secondary">
                {detail}
              </Text>
            </View>
          </View>
        ))}
      </Card>
      {!pro && (
        <>
          {price.state === 'loading' && <ActivityIndicator color={colors.accent} />}
          {price.state === 'ready' && <Button label={busy ? 'Bekleniyor…' : `${price.price} · Satın al`} disabled={busy} onPress={buy} />}
          {price.state === 'missing' && (
            <>
              <Text variant="caption" tone="danger" style={styles.center}>
                Fiyat App Store’dan alınamadı. Bağlantını kontrol edip tekrar dene.
              </Text>
              <Button label="Tekrar dene" variant="secondary" onPress={loadPrice} />
            </>
          )}
          <Button label="Satın almayı geri yükle" variant="secondary" disabled={busy} onPress={restore} />
          <Text variant="small" tone="secondary" style={styles.center}>
            Okuma, notlar, sesli okuma ve yedekleme ücretsiz kalır. Eklediğin kitaplar hiçbir zaman kilitlenmez. Aynı
            Apple hesabını kullanan cihazlarında yeniden ödeme gerekmez.
          </Text>
          <Text variant="small" tone="accent" accessibilityRole="link" style={styles.center} onPress={() => void Linking.openURL(TERMS)}>
            Kullanım koşulları
          </Text>
        </>
      )}
      <Button label="Kapat" variant="secondary" onPress={() => router.back()} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: spacing.xl, gap: spacing.md, width: '100%', maxWidth: 560, alignSelf: 'center' },
  intro: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.lg },
  center: { textAlign: 'center' },
  features: { gap: spacing.lg },
  feature: { flexDirection: 'row', gap: spacing.md },
});
