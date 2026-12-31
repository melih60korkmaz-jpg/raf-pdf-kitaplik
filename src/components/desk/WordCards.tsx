import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '../../theme/ThemeProvider';
import { radius, spacing } from '../../theme/tokens';
import type { Word } from '../../types/models';
import { Button } from '../common/Button';
import { Sheet } from '../common/Sheet';
import { Text } from '../common/Text';

function shuffle<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** Karışık sırayla çalışma: önce kelime, dokununca anlamı. */
export function WordCards({ words, onClose }: { words: Word[]; onClose: () => void }) {
  const { colors } = useTheme();
  const [deck] = useState(() => shuffle(words));
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const word = deck[index];
  const go = (delta: number) => {
    setIndex(index + delta);
    setOpen(false);
  };
  return (
    <Sheet title={`Kelime ${index + 1} / ${deck.length}`} onClose={onClose}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={open ? 'Kelimeyi göster' : 'Anlamını göster'}
        onPress={() => setOpen(!open)}
        style={[styles.card, { backgroundColor: colors.card, borderColor: colors.divider }]}>
        <Text variant="largeTitle" style={styles.center}>
          {word.word}
        </Text>
        {open ? (
          <>
            <Text style={styles.center}>{word.meaning || 'Anlamı henüz yazılmadı.'}</Text>
            {!!word.example && (
              <Text variant="caption" tone="secondary" style={styles.center}>
                “{word.example}”
              </Text>
            )}
            {!!word.comment && (
              <Text variant="caption" style={styles.center}>
                {word.comment}
              </Text>
            )}
          </>
        ) : (
          <Text variant="caption" tone="secondary">
            Anlamı için dokun
          </Text>
        )}
      </Pressable>
      <View style={styles.actions}>
        <View style={styles.flex}>
          <Button label="Önceki" variant="secondary" disabled={index === 0} onPress={() => go(-1)} />
        </View>
        <View style={styles.flex}>
          {index < deck.length - 1 ? <Button label="Sonraki" onPress={() => go(1)} /> : <Button label="Bitir" onPress={onClose} />}
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { minHeight: 260, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.xl, borderRadius: radius.lg, borderWidth: 1 },
  center: { textAlign: 'center' },
  actions: { flexDirection: 'row', gap: spacing.md, paddingTop: spacing.lg },
});
