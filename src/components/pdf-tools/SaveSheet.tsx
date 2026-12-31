import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { useTheme } from '../../theme/ThemeProvider';
import { radius, spacing } from '../../theme/tokens';
import { Button } from '../common/Button';
import { Chip } from '../common/Chip';
import { Sheet } from '../common/Sheet';
import { Text } from '../common/Text';

export type SaveTarget = 'book' | 'export' | 'replace';

interface Props {
  total: number;
  selected: number;
  initialName: string;
  onSave: (target: SaveTarget, onlySelected: boolean, name: string, withRecords: boolean) => void;
  onClose: () => void;
}

/** Asıl PDF'e dokunmayan seçenekler öndedir; değiştirmek ayrıca onay ister. */
export function SaveSheet({ total, selected, initialName, onSave, onClose }: Props) {
  const { colors } = useTheme();
  const [onlySelected, setOnlySelected] = useState(selected > 0);
  const [name, setName] = useState(initialName);
  const [withRecords, setWithRecords] = useState(true);
  const save = (target: SaveTarget) => onSave(target, onlySelected, name.trim() || initialName, withRecords);
  return (
    <Sheet title="Yeni PDF" onClose={onClose}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        {selected > 0 && (
          <View style={styles.row}>
            <Chip label={`Seçilen ${selected} sayfa`} selected={onlySelected} onPress={() => setOnlySelected(true)} />
            <Chip label={`Bütün sayfalar (${total})`} selected={!onlySelected} onPress={() => setOnlySelected(false)} />
          </View>
        )}
        <TextInput
          accessibilityLabel="Yeni PDF adı"
          value={name}
          maxLength={120}
          onChangeText={setName}
          style={[styles.input, { color: colors.text, borderColor: colors.divider, backgroundColor: colors.card }]}
        />
        <View style={styles.row}>
          <Chip label="Not ve işaretler de aktarılsın" selected={withRecords} onPress={() => setWithRecords(!withRecords)} />
        </View>
        <Button label="Yeni kitap olarak ekle" icon="library-outline" onPress={() => save('book')} />
        <Button label="Dosya olarak dışa aktar" icon="share-outline" variant="secondary" onPress={() => save('export')} />
        <Text variant="caption" tone="secondary">
          Bu iki seçenekte asıl PDF olduğu gibi kalır. Dışa aktarılan dosyada notlar bulunmaz.
        </Text>
        {!onlySelected && <Button label="Asıl PDF'i değiştir" icon="swap-horizontal" variant="danger" onPress={() => save('replace')} />}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, paddingBottom: spacing.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  input: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, fontSize: 16 },
});
