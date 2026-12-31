import { Linking, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { useSettings } from '../../features/settings/SettingsProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { spacing } from '../../theme/tokens';
import type { Book, Settings } from '../../types/models';
import { Button } from '../common/Button';
import { Chip } from '../common/Chip';
import { IconButton } from '../common/IconButton';
import { Text } from '../common/Text';
import { ReadingThemePanel } from './ReadingThemePanel';

type ChoiceKey = 'pageLayout' | 'pageMode' | 'pageDirection' | 'pageTransition' | 'pageFit';

function Choice<K extends ChoiceKey>({ label, setting, options }: { label: string; setting: K; options: [Settings[K], string][] }) {
  const { settings, updateSetting } = useSettings();
  return (
    <View style={styles.group}>
      <Text variant="heading">{label}</Text>
      <View style={styles.row}>
        {options.map(([value, name]) => (
          <Chip key={value} label={name} selected={settings[setting] === value} onPress={() => updateSetting(setting, value)} />
        ))}
      </View>
    </View>
  );
}

/** Metin görünümünün dizgi ayarları: en az, en çok, adım ve yazılışı. */
const TYPESETTING: { key: 'textSize' | 'lineHeight' | 'paragraphGap' | 'textMargin' | 'textWidth'; label: string; min: number; max: number; step: number; show: (v: number) => string }[] = [
  { key: 'textSize', label: 'Yazı boyutu', min: 13, max: 34, step: 1, show: (v) => String(v) },
  { key: 'lineHeight', label: 'Satır aralığı', min: 1.2, max: 2.2, step: 0.1, show: (v) => v.toFixed(1).replace('.', ',') },
  { key: 'paragraphGap', label: 'Paragraf aralığı', min: 0, max: 2, step: 0.2, show: (v) => v.toFixed(1).replace('.', ',') },
  { key: 'textMargin', label: 'Kenar boşlukları', min: 8, max: 64, step: 8, show: (v) => String(v) },
  { key: 'textWidth', label: 'Okuma genişliği', min: 60, max: 100, step: 10, show: (v) => `%${v}` },
];

type Arrangement = 'single' | 'double' | 'scroll';
const LAYOUTS: [Arrangement, string][] = [['single', 'Tek sayfa'], ['double', 'Çift sayfa'], ['scroll', 'Dikey kaydırma']];

/** Okuma tercihleri; hem okuyucuda hem genel ayarlarda kullanılır. Okuyucuda `book` verilir. */
export function ReaderPreferences({ book }: { book?: Book }) {
  const { settings, updateSetting } = useSettings();
  const { colors } = useTheme();
  const toggle = (key: 'keepAwake' | 'paperEffect' | 'landscapeSpread' | 'pageSound' | 'pageHaptic' | 'soundInSilent', label: string) => (
    <View style={styles.toggle}>
      <Text style={styles.flex}>{label}</Text>
      <Switch value={settings[key]} onValueChange={(value) => updateSetting(key, value)} trackColor={{ true: colors.accent }} accessibilityLabel={label} />
    </View>
  );
  const reflow = settings.pageLayout === 'reflow';
  const arrangement: Arrangement = settings.pageMode === 'scroll' ? 'scroll' : settings.twoPages && !reflow ? 'double' : 'single';
  const arrange = (next: Arrangement) => {
    updateSetting('pageMode', next === 'scroll' ? 'scroll' : 'paged');
    if (next !== 'scroll' && !reflow) updateSetting('twoPages', next === 'double');
  };
  const brightness = (delta: number) =>
    updateSetting('brightness', Math.round(Math.min(1, Math.max(0.5, settings.brightness + delta)) * 10) / 10);

  return (
    <View style={styles.all}>
      <View style={styles.group}>
        <Text variant="heading">Okuma modları</Text>
        <ReadingThemePanel book={book} />
      </View>
      <Choice label="Sayfa görünümü" setting="pageLayout" options={[['original', 'Özgün PDF'], ['reflow', 'Metin']]} />
      {reflow && (
        <View>
          {TYPESETTING.map(({ key, label, min, max, step, show }) => {
            const move = (delta: number) => updateSetting(key, Math.round(Math.min(max, Math.max(min, settings[key] + delta)) * 10) / 10);
            return (
              <View key={key} style={styles.toggle}>
                <Text style={styles.flex}>{label}</Text>
                <IconButton icon="remove-circle-outline" label={`${label}: azalt`} onPress={() => move(-step)} />
                <Text style={styles.value}>{show(settings[key])}</Text>
                <IconButton icon="add-circle-outline" label={`${label}: artır`} onPress={() => move(step)} />
              </View>
            );
          })}
        </View>
      )}
      <Text variant="small" tone="secondary">
        {reflow
          ? 'Yazı, PDF’in metninden yeniden dizilir. Tablo, formül ve çizimlerin düzeni bozulabilir; onlar için Özgün PDF’e dön. Metni olmayan taranmış sayfalar resim olarak görünür.'
          : 'Özgün görünümde PDF’in düzeni korunur. Yazıyı büyütüp satır aralığını ayarlamak için Metin görünümünü seç.'}
      </Text>
      <View style={styles.group}>
        <Text variant="heading">Sayfa düzeni</Text>
        <View style={styles.row}>
          {(reflow ? LAYOUTS.filter(([key]) => key !== 'double') : LAYOUTS).map(([key, name]) => (
            <Chip key={key} label={name} selected={arrangement === key} onPress={() => arrange(key)} />
          ))}
        </View>
      </View>
      {!reflow && (
        <>
          <Choice label="Sayfaya sığdırma" setting="pageFit" options={[['width', 'Genişliğe'], ['page', 'Tam sayfa']]} />
          {toggle('paperEffect', 'Kâğıt dokusu ve sayfa kenarları')}
        </>
      )}
      {settings.pageMode === 'paged' && (
        <>
          <Choice label="Sayfa yönü" setting="pageDirection" options={[['ltr', 'Soldan sağa'], ['rtl', 'Sağdan sola']]} />
          <Choice label="Sayfa animasyonu" setting="pageTransition" options={[['curl', 'Kıvrılma'], ['slide', 'Kaydırmalı'], ['none', 'Yok']]} />
          {reflow && settings.pageTransition === 'curl' && (
            <Text variant="small" tone="secondary">
              Kıvrılma özgün sayfada çalışır; Metin görünümünde sayfalar kayarak geçer.
            </Text>
          )}
          {arrangement === 'single' && !reflow && toggle('landscapeSpread', 'Yatay tutunca çift sayfa')}
          {toggle('pageSound', 'Sayfa çevirme sesi')}
          {settings.pageSound && toggle('soundInSilent', 'Telefon sessizdeyken de çalsın')}
          {toggle('pageHaptic', 'Çevirirken hafif titreşim')}
          {!reflow && settings.pageTransition === 'curl' && (
            <Text variant="small" tone="secondary">
              Yakınlaştırınca kaydırmayı sayfanın kenarından öteye sürdürerek veya kenara dokunarak çevirebilirsin.
            </Text>
          )}
        </>
      )}
      <View style={styles.toggle}>
        <Text style={styles.flex}>Sayfa parlaklığı</Text>
        <IconButton icon="remove-circle-outline" label="Parlaklığı azalt" onPress={() => brightness(-0.1)} />
        <Text>%{Math.round(settings.brightness * 100)}</Text>
        <IconButton icon="add-circle-outline" label="Parlaklığı artır" onPress={() => brightness(0.1)} />
      </View>
      {toggle('keepAwake', 'Okurken ekran kilitlenmesin')}
      <Button variant="secondary" icon="sunny-outline" label="Sistem ayarlarını aç" onPress={() => Linking.openSettings()} />
      <Text variant="small" tone="secondary">
        Kenara dokunmak sayfayı çevirir, ortaya dokunmak araç çubuklarını gizler. Odaklanma modunda sayfa tam ekrana yerleşir. Özgün görünümde
        iki parmakla veya çift dokunarak yakınlaştırabilirsin.
      </Text>
    </View>
  );
}

export function ReaderSettingsScroll({ book }: { book: Book }) {
  return (
    <ScrollView keyboardShouldPersistTaps="handled">
      <ReaderPreferences book={book} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  all: { gap: spacing.lg, paddingBottom: spacing.md },
  group: { gap: spacing.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  value: { minWidth: 40, textAlign: 'center' },
  toggle: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: spacing.sm },
});
