import { useState } from 'react';
import { Alert, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { contrast, mix, parseHex, readability, type ReadingTheme } from '../../services/pdf/readingTheme';
import { useTheme } from '../../theme/ThemeProvider';
import { radius, spacing } from '../../theme/tokens';
import { Button } from '../common/Button';
import { Chip } from '../common/Chip';
import { Text } from '../common/Text';

type Part = 'background' | 'text';

const PART_NAMES: Record<Part, string> = { background: 'Arka plan', text: 'Metin' };
/** Her sütun bir renk ailesi: nötr, krem, sarı, yeşil, turkuaz, mavi, mor, pembe. */
const FAMILIES = ['#808080', '#A67C45', '#B59A2E', '#5E8C4A', '#3F8F8A', '#3F6FA8', '#7A5CA8', '#B0567A'];
const PALETTE = [
  ...FAMILIES.map((c) => mix(c, '#FFFFFF', 0.86)),
  ...FAMILIES.map((c) => mix(c, '#FFFFFF', 0.62)),
  ...FAMILIES,
  ...FAMILIES.map((c) => mix(c, '#000000', 0.45)),
  ...FAMILIES.map((c) => mix(c, '#000000', 0.74)),
];
const SHADES = [-0.24, -0.12, -0.05, 0.05, 0.12, 0.24];

interface Props {
  initial: ReadingTheme;
  onSave: (theme: ReadingTheme) => void;
  onCancel: () => void;
  onDelete?: () => void;
}

export function ThemeEditor({ initial, onSave, onCancel, onDelete }: Props) {
  const { colors } = useTheme();
  const [name, setName] = useState(initial.name);
  const [draft, setDraft] = useState({ background: initial.background, text: initial.text });
  const [part, setPart] = useState<Part>('background');
  // Yazılmakta olan kod henüz geçerli bir renk olmayabilir.
  const [typed, setTyped] = useState<string | null>(null);

  const current = draft[part];
  const pick = (color: string) => {
    setDraft({ ...draft, [part]: color });
    setTyped(null);
  };
  const type = (value: string) => {
    setTyped(value);
    const color = parseHex(value);
    if (color) setDraft({ ...draft, [part]: color });
  };
  const ratio = contrast(draft.background, draft.text);
  const level = readability(draft);
  const invalid = typed !== null && !parseHex(typed);

  const save = () => {
    if (!name.trim()) return Alert.alert('Temaya bir ad ver');
    if (invalid) return Alert.alert('Renk kodu geçersiz', 'Örnek: #F4EBDD');
    const theme = { ...initial, ...draft, name: name.trim() };
    if (level !== 'poor') return onSave(theme);
    Alert.alert('Yazı zor okunacak', 'Metin ve arka plan rengi birbirine çok yakın. Yine de kaydedilsin mi?', [
      { text: 'Düzenlemeye dön', style: 'cancel' },
      { text: 'Yine de kaydet', onPress: () => onSave(theme) },
    ]);
  };

  const swatch = (color: string, label = color) => (
    <Pressable
      key={label}
      accessibilityRole="button"
      accessibilityLabel={`${PART_NAMES[part]} rengi ${label}`}
      accessibilityState={{ selected: color === current }}
      onPress={() => pick(color)}
      style={styles.cell}>
      <View style={[styles.swatch, { backgroundColor: color, borderColor: color === current ? colors.accent : colors.divider, borderWidth: color === current ? 3 : 1 }]} />
    </Pressable>
  );

  return (
    <View style={styles.all}>
      <View accessibilityLabel="Tema önizlemesi" style={[styles.preview, { backgroundColor: draft.background, borderColor: colors.divider }]}>
        <Text variant="title" style={{ color: draft.text }}>
          {name.trim() || 'Yeni tema'}
        </Text>
        <Text style={{ color: draft.text }}>Bir kitabı açtığında sayfa ve yazı bu renklerle görünecek.</Text>
      </View>
      <Text variant="caption" tone={level === 'good' ? 'secondary' : 'danger'}>
        {`Karşıtlık ${ratio.toFixed(1).replace('.', ',')}:1 · `}
        {{ good: 'rahat okunur', weak: 'düşük; uzun okumada göz yorabilir (en az 4,5 önerilir)', poor: 'çok düşük; yazı zor okunur (en az 4,5 önerilir)' }[level]}
      </Text>
      <TextInput
        accessibilityLabel="Tema adı"
        placeholder="Tema adı"
        placeholderTextColor={colors.textSecondary}
        value={name}
        maxLength={24}
        onChangeText={setName}
        returnKeyType="done"
        style={[styles.input, { color: colors.text, borderColor: colors.divider }]}
      />
      <View style={styles.row}>
        {(['background', 'text'] as const).map((key) => (
          <Chip
            key={key}
            label={PART_NAMES[key]}
            selected={part === key}
            onPress={() => {
              setPart(key);
              setTyped(null);
            }}
          />
        ))}
        <TextInput
          accessibilityLabel={`${PART_NAMES[part]} renk kodu`}
          placeholder="#F4EBDD"
          placeholderTextColor={colors.textSecondary}
          value={typed ?? current}
          maxLength={7}
          autoCapitalize="characters"
          autoCorrect={false}
          onChangeText={type}
          returnKeyType="done"
          style={[styles.input, styles.flex, { color: colors.text, borderColor: invalid ? colors.danger : colors.divider }]}
        />
      </View>
      <View style={styles.palette}>{PALETTE.map((color) => swatch(color))}</View>
      <Text variant="caption" tone="secondary">
        Seçili rengin koyu ve açık tonları
      </Text>
      <View style={styles.palette}>
        {SHADES.map((amount) => swatch(mix(current, amount < 0 ? '#000000' : '#FFFFFF', Math.abs(amount)), `ton ${amount > 0 ? 'açık' : 'koyu'} ${Math.abs(amount)}`))}
        {swatch('#000000', 'siyah')}
        {swatch('#FFFFFF', 'beyaz')}
      </View>
      <View style={styles.row}>
        <View style={styles.flex}>
          <Button label="Vazgeç" variant="secondary" onPress={onCancel} />
        </View>
        <View style={styles.flex}>
          <Button label="Kaydet" onPress={save} />
        </View>
      </View>
      {onDelete && <Button label="Temayı sil" variant="danger" onPress={onDelete} />}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  all: { gap: spacing.md, paddingBottom: spacing.md },
  preview: { borderRadius: radius.lg, borderWidth: 1, padding: spacing.lg, gap: spacing.sm },
  input: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: spacing.md, minHeight: 44, minWidth: 0, fontSize: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  palette: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: '12.5%', height: 40, alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 32, height: 32, borderRadius: 16 },
});
