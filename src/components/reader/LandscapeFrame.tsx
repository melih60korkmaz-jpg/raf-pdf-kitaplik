import { StyleSheet, View } from 'react-native';

import { percent } from '../../features/pdf-reader/scrub';
import { spacing } from '../../theme/tokens';
import { Text } from '../common/Text';

/** Yatay okumanın üst satırı: yalnızca kitabın adı. */
export function LandscapeTitle({ title, color }: { title: string; color: string }) {
  return (
    <View style={styles.header}>
      <Text variant="small" numberOfLines={1} style={[styles.quiet, { color }]}>
        {title}
      </Text>
    </View>
  );
}

interface ProgressProps {
  page: number;
  pageCount: number;
  progress: number;
  chapter: string | null;
  color: string;
  accent: string;
  bottom: number;
}

/** Yatay okumanın alt satırı: bölüm, sayfa ve ince ilerleme çizgisi. */
export function LandscapeProgress({ page, pageCount, progress, chapter, color, accent, bottom }: ProgressProps) {
  return (
    <View accessibilityLabel="Yatay okuma ilerlemesi" style={[styles.footer, { paddingBottom: Math.max(4, bottom - 10) }]}>
      <View style={styles.row}>
        <Text variant="small" numberOfLines={1} style={[styles.quiet, styles.chapter, { color }]}>
          {chapter ?? ''}
        </Text>
        <Text variant="small" style={[styles.quiet, { color }]}>
          {page} / {pageCount || '…'} · {percent(progress)}
        </Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.rail, { backgroundColor: color }]} />
        <View style={[styles.done, { width: `${progress * 100}%`, backgroundColor: accent }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { height: 28, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xxl },
  quiet: { opacity: 0.6 },
  footer: { paddingHorizontal: spacing.xl, gap: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.lg },
  chapter: { flexShrink: 1 },
  track: { height: 2 },
  rail: { ...StyleSheet.absoluteFill, borderRadius: 1, opacity: 0.18 },
  done: { height: 2, borderRadius: 1 },
});
