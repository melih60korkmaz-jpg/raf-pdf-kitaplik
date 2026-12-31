import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { MAX_PARTS, splitAt, splitByChapters, splitEvery, type PageItem, type Part } from '../../features/pdf-tools/pageList';
import { useTheme } from '../../theme/ThemeProvider';
import { radius, spacing } from '../../theme/tokens';
import type { Chapter } from '../../types/models';
import { Button } from '../common/Button';
import { Chip } from '../common/Chip';
import { Sheet } from '../common/Sheet';
import { Text } from '../common/Text';

interface Props {
  items: PageItem[];
  selected: ReadonlySet<string>;
  chapters: Chapter[];
  onSplit: (parts: Part[]) => void;
  onClose: () => void;
}

type Mode = 'every' | 'selected' | 'chapters';

export function SplitSheet({ items, selected, chapters, onSplit, onClose }: Props) {
  const { colors } = useTheme();
  const [mode, setMode] = useState<Mode>(selected.size ? 'selected' : 'every');
  const [size, setSize] = useState(String(Math.max(1, Math.ceil(items.length / 2))));
  const parts =
    mode === 'every' ? (+size > 0 ? splitEvery(items, Math.floor(+size)) : []) : mode === 'selected' ? splitAt(items, selected) : splitByChapters(items, chapters);
  const problem = parts.length < 2 ? 'Bu seçimle tek parça çıkıyor.' : parts.length > MAX_PARTS ? `En fazla ${MAX_PARTS} parçaya bölünebilir.` : null;
  const hasChapters = chapters.some((c) => c.depth === 0);
  return (
    <Sheet title="PDF'i böl" onClose={onClose}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <View style={styles.row}>
          <Chip label="Sayfa sayısıyla" selected={mode === 'every'} onPress={() => setMode('every')} />
          <Chip label="Seçili sayfalardan" selected={mode === 'selected'} onPress={() => setMode('selected')} />
          {hasChapters && <Chip label="Bölümlere göre" selected={mode === 'chapters'} onPress={() => setMode('chapters')} />}
        </View>
        {mode === 'every' && (
          <TextInput
            accessibilityLabel="Her parçadaki sayfa sayısı"
            keyboardType="number-pad"
            maxLength={5}
            value={size}
            onChangeText={(text) => setSize(text.replace(/\D/g, ''))}
            style={[styles.input, { color: colors.text, borderColor: colors.divider, backgroundColor: colors.card }]}
          />
        )}
        {mode === 'selected' && (
          <Text variant="caption" tone="secondary">
            Seçtiğin her sayfa yeni bir parçanın ilk sayfası olur.
          </Text>
        )}
        {problem ? (
          <Text tone="secondary">{problem}</Text>
        ) : (
          <>
            {parts.slice(0, 8).map((part, i) => (
              <Text key={i} variant="caption" numberOfLines={1}>
                {part.name} · {part.items.length} sayfa
              </Text>
            ))}
            {parts.length > 8 && (
              <Text variant="caption" tone="secondary">
                ve {parts.length - 8} parça daha
              </Text>
            )}
          </>
        )}
        <Button label={problem ? 'Böl' : `${parts.length} ayrı kitap olarak ekle`} icon="cut-outline" disabled={!!problem} onPress={() => onSplit(parts)} />
        <Text variant="caption" tone="secondary">
          Asıl PDF olduğu gibi kalır; her parça kendi sayfalarındaki notlarla eklenir.
        </Text>
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, paddingBottom: spacing.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  input: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, fontSize: 16 },
});
