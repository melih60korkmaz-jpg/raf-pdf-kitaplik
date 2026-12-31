import { Linking, ScrollView, StyleSheet, Switch, useWindowDimensions, View } from 'react-native';

import { isPhone } from '../../features/pdf-reader/landscape';
import { useSettings } from '../../features/settings/SettingsProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { spacing } from '../../theme/tokens';
import type { TextFont } from '../../services/pdf/protocol';
import type { Book, Settings } from '../../types/models';
import { Button } from '../common/Button';
import { Chip } from '../common/Chip';
import { IconButton } from '../common/IconButton';
import { Text } from '../common/Text';
import { ReadingThemePanel } from './ReadingThemePanel';

type ChoiceKey = 'textFont' | 'textAlign' | 'pageLayout' | 'pageMode' | 'pageDirection' | 'pageTransition' | 'pageFit';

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
const TYPESETTING: { key: 'letterSpacing' | 'textSize' | 'lineHeight' | 'paragraphGap' | 'textMargin' | 'textWidth'; label: string; min: number; max: number; step: number; show: (v: number) => string }[] = [
  { key: 'textSize', label: 'Yazı boyutu', min: 13, max: 34, step: 1, show: (v) => String(v) },
  { key: 'lineHeight', label: 'Satır aralığı', min: 1.2, max: 2.2, step: 0.1, show: (v) => v.toFixed(1).replace('.', ',') },
  { key: 'paragraphGap', label: 'Paragraf aralığı', min: 0, max: 2, step: 0.2, show: (v) => v.toFixed(1).replace('.', ',') },
  { key: 'letterSpacing', label: 'Harf aralığı', min: 0, max: 0.12, step: 0.02, show: (v) => (v ? `%${Math.round(v * 100)}` : 'Normal') },
  { key: 'textMargin', label: 'Kenar boşlukları', min: 8, max: 64, step: 8, show: (v) => String(v) },
  { key: 'textWidth', label: 'Okuma genişliği', min: 60, max: 100, step: 10, show: (v) => `%${v}` },
];

const FONTS: [TextFont, string][] = [['serif', 'Sistem Serif'], ['sans', 'Sistem Sans'], ['georgia', 'Georgia'], ['literata', 'Literata'], ['lora', 'Lora']];
const SIZES: [number, string][] = [[16, 'Küçük'], [19, 'Normal'], [23, 'Büyük'], [28, 'Çok büyük']];

/** Metin görünümünün yazı tipi, boyu ve dizgisi; dikey ve yatay okumada ortaktır. */
function TextPreferences() {
  const { settings, updateSetting } = useSettings();
  return (
    <>
      <Choice label="Yazı tipi" setting="textFont" options={FONTS} />
      <View style={styles.group}>
        <Text variant="heading">Yazı boyutu</Text>
        <View style={styles.row}>
          {SIZES.map(([size, name]) => (
            <Chip key={size} label={name} selected={settings.textSize === size} onPress={() => updateSetting('textSize', size)} />
          ))}
        </View>
      </View>
      <View>
        {TYPESETTING.map(({ key, label, min, max, step, show }) => {
          const move = (delta: number) => updateSetting(key, Math.round(Math.min(max, Math.max(min, settings[key] + delta)) * 100) / 100);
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
      <Choice label="Hizalama" setting="textAlign" options={[['left', 'Sola dayalı'], ['justify', 'İki yana yaslı']]} />
    </>
  );
}

type Sideways = 'text' | 'double' | 'single';

/** Telefon yatırılınca ne gösterileceği. */
function SidewaysChoice() {
  const { settings, updateSetting } = useSettings();
  const value: Sideways = settings.landscapeText ? 'text' : settings.landscapeSpread ? 'double' : 'single';
  const choose = (next: Sideways) => {
    updateSetting('landscapeText', next === 'text');
    if (next !== 'text') updateSetting('landscapeSpread', next === 'double');
  };
  return (
    <View style={styles.group}>
      <Text variant="heading">Telefon yatayken</Text>
      <View style={styles.row}>
        {([['text', 'Metin'], ['double', 'Çift sayfa'], ['single', 'Tek sayfa']] as const).map(([key, name]) => (
          <Chip key={key} label={name} selected={value === key} onPress={() => choose(key)} />
        ))}
      </View>
      {value === 'text' && (
        <Text variant="small" tone="secondary">
          Yazı ekranın enine göre yeniden dizilir ve aşağı kaydırılarak okunur. Metni olmayan taranmış kitaplarda PDF sayfası gösterilir.
        </Text>
      )}
    </View>
  );
}

type Arrangement = 'single' | 'double' | 'scroll';
const LAYOUTS: [Arrangement, string][] = [['single', 'Tek sayfa'], ['double', 'Çift sayfa'], ['scroll', 'Dikey kaydırma']];

/** Okuma tercihleri; hem okuyucuda hem genel ayarlarda kullanılır. Okuyucuda `book` verilir; `landscape`: yatay okumadan açıldı. */
export function ReaderPreferences({ book, landscape }: { book?: Book; landscape?: boolean }) {
  const { settings, updateSetting } = useSettings();
  const { colors } = useTheme();
  const phone = isPhone(useWindowDimensions());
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

  const themes = (
    <View style={styles.group}>
      <Text variant="heading">Okuma modları</Text>
      <ReadingThemePanel book={book} />
    </View>
  );
  const light = (
    <View style={styles.toggle}>
      <Text style={styles.flex}>Sayfa parlaklığı</Text>
      <IconButton icon="remove-circle-outline" label="Parlaklığı azalt" onPress={() => brightness(-0.1)} />
      <Text>%{Math.round(settings.brightness * 100)}</Text>
      <IconButton icon="add-circle-outline" label="Parlaklığı artır" onPress={() => brightness(0.1)} />
    </View>
  );

  if (landscape) {
    return (
      <View style={styles.all}>
        {themes}
        <TextPreferences />
        {light}
        {toggle('keepAwake', 'Okurken ekran kilitlenmesin')}
        <SidewaysChoice />
      </View>
    );
  }

  return (
    <View style={styles.all}>
      {themes}
      <Choice label="Sayfa görünümü" setting="pageLayout" options={[['original', 'Özgün PDF'], ['reflow', 'Metin']]} />
      {reflow && <TextPreferences />}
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
          {!phone && arrangement === 'single' && !reflow && toggle('landscapeSpread', 'Yatay tutunca çift sayfa')}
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
      {phone && <SidewaysChoice />}
      {light}
      {toggle('keepAwake', 'Okurken ekran kilitlenmesin')}
      <Button variant="secondary" icon="sunny-outline" label="Sistem ayarlarını aç" onPress={() => Linking.openSettings()} />
      <Text variant="small" tone="secondary">
        Kenara dokunmak sayfayı çevirir, ortaya dokunmak araç çubuklarını gizler. Odaklanma modunda sayfa tam ekrana yerleşir. Özgün görünümde
        iki parmakla veya çift dokunarak yakınlaştırabilirsin.
      </Text>
    </View>
  );
}

export function ReaderSettingsScroll({ book, landscape }: { book: Book; landscape: boolean }) {
  return (
    <ScrollView keyboardShouldPersistTaps="handled">
      <ReaderPreferences book={book} landscape={landscape} />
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
