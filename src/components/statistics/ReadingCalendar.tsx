import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { dayKey, formatDuration, monthDays } from '../../features/statistics/reading';
import { useTheme } from '../../theme/ThemeProvider';
import { radius, spacing } from '../../theme/tokens';
import { formatDate } from '../../utils/format';
import { IconButton } from '../common/IconButton';
import { Text } from '../common/Text';

const WEEKDAYS = ['Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct', 'Pz'];

/** Ay takvimi: gün ne kadar doluysa günlük hedefe o kadar yaklaşılmış. Güne dokununca süre yazılır. */
export function ReadingCalendar({ days, goalSeconds }: { days: Map<string, number>; goalSeconds: number }) {
  const { colors } = useTheme();
  const [offset, setOffset] = useState(0);
  const now = Date.now();
  const [selected, setSelected] = useState(now);
  const { first, leading, dates } = monthDays(now, offset);
  const seconds = (time: number) => days.get(dayKey(time)) ?? 0;
  return (
    <View style={styles.block}>
      <View style={styles.header}>
        <IconButton icon="chevron-back" label="Önceki ay" onPress={() => setOffset(offset - 1)} />
        <Text variant="heading">{new Date(first).toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' })}</Text>
        <IconButton icon="chevron-forward" label="Sonraki ay" disabled={offset === 0} onPress={() => setOffset(offset + 1)} />
      </View>
      <View style={styles.grid}>
        {WEEKDAYS.map((name) => (
          <Text key={name} variant="small" tone="secondary" style={[styles.cell, styles.weekday]}>
            {name}
          </Text>
        ))}
        {Array.from({ length: leading }, (_, i) => (
          <View key={i} style={styles.cell} />
        ))}
        {dates.map((time) => {
          const read = seconds(time);
          return (
            <Pressable
              key={time}
              accessibilityRole="button"
              accessibilityLabel={`${formatDate(time)}: ${read ? formatDuration(read) : 'okuma yok'}`}
              onPress={() => setSelected(time)}
              style={styles.cell}>
              <View style={[styles.day, { borderColor: dayKey(time) === dayKey(selected) ? colors.text : 'transparent' }]}>
                {/* Koyuluk üç adımdır: hedefin yarısının altı, yarısı ve üstü, tamamı. */}
                {read > 0 && (
                  <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.chart, opacity: read >= goalSeconds ? 0.6 : read >= goalSeconds / 2 ? 0.42 : 0.25 }]} />
                )}
                <Text variant="small" tone={time > now ? 'secondary' : 'primary'}>
                  {new Date(time).getDate()}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <Text variant="caption" tone="secondary">
        {formatDate(selected)}: {seconds(selected) ? formatDuration(seconds(selected)) : 'okuma yok'}
      </Text>
      <Text variant="small" tone="secondary">
        En koyu günlerde {formatDuration(goalSeconds)} hedefine ulaştın.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 2 },
  weekday: { textAlign: 'center' },
  day: { width: 36, height: 36, borderRadius: radius.sm, borderWidth: 1.5, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
});
