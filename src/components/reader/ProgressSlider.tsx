import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '../../theme/ThemeProvider';
import { radius, spacing } from '../../theme/tokens';
import { Text } from '../common/Text';
import { pageFraction, scrubSpeed } from '../../features/pdf-reader/scrub';

const BUBBLE = 190;

interface Props {
  page: number;
  pageCount: number;
  onChange: (page: number) => void;
  /** Sürüklerken balonda sayfanın bölüm adı. */
  chapterName: (page: number) => string | null;
}

/**
 * Sürüklenebilir ilerleme çubuğu; sürüklerken yalnızca balon güncellenir, bırakınca sayfaya gidilir.
 * Parmak yukarı çekildikçe hareket yavaşlar: uzun kitaplarda tek tek sayfa seçilebilir.
 */
export function ProgressSlider({ page, pageCount, onChange, chapterName }: Props) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(1);
  const drag = useRef({ x: 0, y: 0, fraction: 0 });
  const [target, setTarget] = useState<{ page: number; speed: number } | null>(null);
  const pageAt = (fraction: number) => Math.round(fraction * (pageCount - 1)) + 1;
  const shown = target?.page ?? page;
  const fraction = pageFraction(shown, pageCount);
  const chapter = target && chapterName(shown);

  return (
    <View
      accessibilityRole="adjustable"
      accessibilityLabel="Okuma ilerlemesi"
      accessibilityValue={{ text: `Sayfa ${shown} / ${pageCount}` }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => onChange(e.nativeEvent.actionName === 'increment' ? page + 1 : page - 1)}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => pageCount > 1}
      onMoveShouldSetResponder={() => pageCount > 1}
      onResponderTerminationRequest={() => false}
      onResponderGrant={({ nativeEvent: e }) => {
        const start = Math.min(1, Math.max(0, e.locationX / width));
        drag.current = { x: e.pageX, y: e.pageY, fraction: start };
        setTarget({ page: pageAt(start), speed: 1 });
      }}
      onResponderMove={({ nativeEvent: e }) => {
        const speed = scrubSpeed(drag.current.y - e.pageY);
        const next = Math.min(1, Math.max(0, drag.current.fraction + ((e.pageX - drag.current.x) / width) * speed));
        drag.current = { ...drag.current, x: e.pageX, fraction: next };
        setTarget({ page: pageAt(next), speed });
      }}
      onResponderRelease={() => {
        onChange(pageAt(drag.current.fraction));
        setTarget(null);
      }}
      onResponderTerminate={() => setTarget(null)}
      style={styles.touch}>
      <View style={[styles.track, { backgroundColor: colors.divider }]}>
        <View style={{ width: `${fraction * 100}%`, height: '100%', backgroundColor: colors.accent }} />
      </View>
      <View style={[styles.thumb, target && styles.held, { left: `${fraction * 100}%`, backgroundColor: colors.accent }]} />
      {target && (
        <View
          style={[
            styles.bubble,
            { left: Math.min(width - BUBBLE, Math.max(0, fraction * width - BUBBLE / 2)), backgroundColor: colors.text },
          ]}>
          <Text variant="heading" style={{ color: colors.background }}>
            Sayfa {shown} / {pageCount}
          </Text>
          {chapter && (
            <Text variant="small" numberOfLines={1} style={{ color: colors.background }}>
              {chapter}
            </Text>
          )}
          {target.speed < 1 && (
            <Text variant="small" style={{ color: colors.background }}>
              Hassas kaydırma
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  touch: { height: 36, justifyContent: 'center', marginHorizontal: spacing.md },
  track: { height: 4, borderRadius: 2, overflow: 'hidden', pointerEvents: 'none' },
  thumb: { position: 'absolute', width: 16, height: 16, borderRadius: 8, marginLeft: -8, pointerEvents: 'none' },
  held: { transform: [{ scale: 1.4 }] },
  bubble: {
    position: 'absolute',
    bottom: 44,
    width: BUBBLE,
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    pointerEvents: 'none',
  },
});
