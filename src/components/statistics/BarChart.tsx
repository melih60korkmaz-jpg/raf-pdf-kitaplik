import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { formatDuration, type Bucket } from '../../features/statistics/reading';
import { useTheme } from '../../theme/ThemeProvider';
import { spacing } from '../../theme/tokens';
import { Text } from '../common/Text';

const HEIGHT = 120;

interface Props {
  bars: Bucket[];
  /** Yalnızca günlük grafikte: kesikli hedef çizgisi. */
  goalSeconds?: number;
  /** Kaçta bir çubuk etiketlenecek. */
  labelEvery: number;
}

/** Okuma süresi: tek seri, tek eksen. Çubuğa dokununca değer görünür. */
export function BarChart({ bars, goalSeconds = 0, labelEvery }: Props) {
  const { colors } = useTheme();
  const [selected, setSelected] = useState(bars.length - 1);
  const max = Math.max(goalSeconds, 1, ...bars.map((d) => d.seconds));
  const picked = bars[Math.min(selected, bars.length - 1)];

  return (
    <View style={styles.chart}>
      <Text variant="caption" tone="secondary">
        {picked.title}: {formatDuration(picked.seconds)}
      </Text>
      <View style={[styles.plot, { borderColor: colors.textSecondary }]}>
        {goalSeconds > 0 && <View style={[styles.goal, { bottom: (goalSeconds / max) * HEIGHT, borderColor: colors.textSecondary }]} />}
        {bars.map((bar, i) => (
          <Pressable
            key={bar.time}
            accessibilityRole="button"
            accessibilityLabel={`${bar.title}: ${formatDuration(bar.seconds)}`}
            onPress={() => setSelected(i)}
            style={styles.column}>
            <View
              style={[
                styles.bar,
                {
                  height: bar.seconds ? Math.max(3, (bar.seconds / max) * HEIGHT) : 0,
                  backgroundColor: colors.chart,
                  opacity: i === selected ? 1 : 0.65,
                },
              ]}
            />
          </Pressable>
        ))}
      </View>
      <View style={styles.labels}>
        {bars.map((bar, i) => (
          <View key={bar.time} style={styles.column}>
            {(bars.length - 1 - i) % labelEvery === 0 && (
              <Text variant="small" tone="secondary" style={styles.label}>
                {bar.label}
              </Text>
            )}
          </View>
        ))}
      </View>
      {goalSeconds > 0 && (
        <Text variant="small" tone="secondary">
          Kesikli çizgi: günlük hedef ({formatDuration(goalSeconds)})
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  chart: { gap: spacing.sm },
  plot: { height: HEIGHT, flexDirection: 'row', alignItems: 'flex-end', gap: 2, borderBottomWidth: 1 },
  goal: { position: 'absolute', left: 0, right: 0, borderTopWidth: 1, borderStyle: 'dashed', opacity: 0.6 },
  column: { flex: 1, height: '100%', justifyContent: 'flex-end', alignItems: 'center' },
  bar: { width: '100%', maxWidth: 24, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  labels: { flexDirection: 'row', gap: 2, height: 18 },
  label: { position: 'absolute', width: 48, textAlign: 'center' },
});
