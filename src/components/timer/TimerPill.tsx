import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet } from 'react-native';

import { clock, remainingOf, type Timer } from '../../features/timer/timer';
import { useTheme } from '../../theme/ThemeProvider';
import { spacing } from '../../theme/tokens';
import { Text } from '../common/Text';
import { useTick } from './TimerSheet';

/** Okuyucunun üst köşesinde kalan süre; araç çubuklarıyla birlikte görünür. */
export function TimerPill({ timer, top, onPress }: { timer: Timer; top: number; onPress: () => void }) {
  const { colors } = useTheme();
  const now = useTick(timer);
  const paused = timer.since === null;
  const time = clock(remainingOf(timer, now));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Zamanlayıcı: ${time} ${paused ? 'duraklatıldı' : 'kaldı'}`}
      hitSlop={8}
      onPress={onPress}
      style={[styles.pill, { top, backgroundColor: colors.card, borderColor: colors.divider }]}>
      <Ionicons name={paused ? 'pause' : 'timer-outline'} size={14} color={colors.accent} />
      <Text variant="caption" style={styles.time}>
        {time}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: { position: 'absolute', right: spacing.md, flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 18, height: 34, paddingHorizontal: spacing.md },
  time: { fontVariant: ['tabular-nums'] },
});
