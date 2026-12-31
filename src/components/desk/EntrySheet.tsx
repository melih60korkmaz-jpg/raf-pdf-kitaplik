import { useRef, useState, type ComponentRef } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { COLOR_NAMES, COLORS, HIGHLIGHT_COLORS } from '../../constants/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { radius, spacing } from '../../theme/tokens';
import type { HighlightColor } from '../../types/models';
import { Button } from '../common/Button';
import { Chip } from '../common/Chip';
import { Sheet } from '../common/Sheet';
import { Text } from '../common/Text';

export interface Field<K extends string> {
  key: K;
  label: string;
  multiline?: boolean;
  required?: boolean;
  /** Kitaptaki sayfa numarası. */
  page?: boolean;
  /** Dokununca alana yazılan hazır değerler. */
  suggestions?: string[];
}

interface Props<K extends string> {
  title: string;
  fields: Field<K>[];
  initial: Record<K, string>;
  /** Verilirse renk etiketi seçilir; null: renksiz. */
  color?: HighlightColor | null;
  pageCount?: number | null;
  onSubmit: (values: Record<K, string>, color: HighlightColor | null) => void;
  onDelete?: () => void;
  onClose: () => void;
}

/** Not, alıntı, kelime ve özetlerin ortak formu. Yazılanlar sorulmadan atılmaz. */
export function EntrySheet<K extends string>({ title, fields, initial, color, pageCount, onSubmit, onDelete, onClose }: Props<K>) {
  const { colors } = useTheme();
  const [values, setValues] = useState(initial);
  const [picked, setPicked] = useState<HighlightColor | null>(color ?? null);
  const [error, setError] = useState<string | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const tops = useRef<Partial<Record<K, number>>>({});
  // Klavye açılıp form kısaldıktan sonra yazılan alan görünür kalsın.
  const reveal = (key: K) => setTimeout(() => scroll.current?.scrollTo({ y: tops.current[key] ?? 0 }), 350);
  const dirty = picked !== (color ?? null) || fields.some(({ key }) => values[key] !== initial[key]);

  const close = () => {
    if (!dirty) return onClose();
    Alert.alert('Değişiklikler atılsın mı?', 'Yazdıkların kaydedilmedi.', [
      { text: 'Yazmayı sürdür', style: 'cancel' },
      { text: 'At', style: 'destructive', onPress: onClose },
    ]);
  };
  const submit = () => {
    for (const { key, label, required, page } of fields) {
      const value = values[key].trim();
      if (required && !value) return setError(`${label} boş olamaz.`);
      if (page && (!/^\d+$/.test(value) || +value < 1 || (pageCount && +value > pageCount))) {
        return setError(pageCount ? `Sayfa 1 ile ${pageCount} arasında olmalı.` : 'Geçerli bir sayfa numarası yaz.');
      }
    }
    onSubmit(Object.fromEntries(fields.map(({ key }) => [key, values[key].trim()])) as Record<K, string>, picked);
    onClose();
  };
  const set = (key: K, value: string) => {
    setValues({ ...values, [key]: value });
    setError(null);
  };

  return (
    <Sheet title={title} onClose={close}>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.form}>
        {fields.map(({ key, label, multiline, page, suggestions }) => (
          <View key={key} style={styles.field} onLayout={(e) => (tops.current[key] = e.nativeEvent.layout.y)}>
            <Text variant="caption" tone="secondary">
              {label}
            </Text>
            <TextInput
              accessibilityLabel={label}
              value={values[key]}
              onChangeText={(value) => set(key, value)}
              onFocus={() => reveal(key)}
              multiline={multiline}
              maxLength={page ? 6 : multiline ? 20000 : 200}
              keyboardType={page ? 'number-pad' : 'default'}
              style={[styles.input, multiline && styles.multiline, { color: colors.text, borderColor: colors.divider, backgroundColor: colors.card }]}
            />
            {!!suggestions?.length && (
              <View style={styles.row}>
                {suggestions.map((value) => (
                  <Chip key={value} label={value} selected={values[key] === value} onPress={() => set(key, values[key] === value ? '' : value)} />
                ))}
              </View>
            )}
          </View>
        ))}
        {color !== undefined && <ColorTags value={picked} onChange={setPicked} />}
        {error && (
          <Text variant="caption" tone="danger">
            {error}
          </Text>
        )}
        <Button label="Kaydet" onPress={submit} />
        {onDelete && (
          <Button
            label="Sil"
            variant="danger"
            icon="trash-outline"
            onPress={() =>
              Alert.alert('Silinsin mi?', 'Bu kayıt kalıcı olarak silinir.', [
                { text: 'Vazgeç', style: 'cancel' },
                {
                  text: 'Sil',
                  style: 'destructive',
                  onPress: () => {
                    onDelete();
                    onClose();
                  },
                },
              ])
            }
          />
        )}
      </ScrollView>
    </Sheet>
  );
}

function ColorTags({ value, onChange }: { value: HighlightColor | null; onChange: (color: HighlightColor | null) => void }) {
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      <Text variant="caption" tone="secondary">
        Renk etiketi
      </Text>
      <View style={styles.row}>
        {[null, ...COLORS].map((color) => (
          <Pressable
            key={color ?? 'none'}
            accessibilityRole="button"
            accessibilityLabel={color ? `${COLOR_NAMES[color]} etiket` : 'Renksiz'}
            accessibilityState={{ selected: value === color }}
            onPress={() => onChange(color)}
            style={[styles.ring, { borderColor: value === color ? colors.accent : 'transparent' }]}>
            <View style={[styles.dot, { backgroundColor: color ? HIGHLIGHT_COLORS[color] : 'transparent', borderColor: colors.divider }]} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.lg, paddingBottom: spacing.md },
  field: { gap: spacing.xs },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingTop: spacing.xs },
  input: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, fontSize: 16 },
  multiline: { minHeight: 110, maxHeight: 260, textAlignVertical: 'top' },
  ring: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 28, height: 28, borderRadius: 14, borderWidth: 1 },
});
