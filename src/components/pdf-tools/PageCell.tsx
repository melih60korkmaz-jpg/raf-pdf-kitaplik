import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import type { PageItem } from '../../features/pdf-tools/pageList';
import type { Thumb } from '../../features/pdf-tools/usePdfTool';
import { useTheme } from '../../theme/ThemeProvider';
import { radius, spacing } from '../../theme/tokens';
import { Text } from '../common/Text';

interface Props {
  item: PageItem;
  position: number;
  width: number;
  thumb?: Thumb;
  selected: boolean;
  /** Birleştirilen kitabın adı; ilk kaynakta yok. */
  origin?: string;
  onPress: (key: string) => void;
}

export const CELL_RATIO = 1.42;
export const CELL_LABEL = 24;

export const PageCell = memo(function PageCell({ item, position, width, thumb, selected, origin, onPress }: Props) {
  const { colors } = useTheme();
  const height = width * CELL_RATIO;
  const ratio = thumb?.ratio ?? 0.7;
  const turned = item.rotate % 180 !== 0;
  // Döndürülmüş hâli kutuya sığacak en büyük boy.
  const imageWidth = turned ? Math.min(height, width * ratio) : Math.min(width, height * ratio);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${position}. sayfa${item.rotate ? `, ${item.rotate} derece döndürülmüş` : ''}${origin ? `, ${origin}` : ''}`}
      onPress={() => onPress(item.key)}
      style={{ width }}>
      <View style={[styles.frame, { height, borderColor: selected ? colors.accent : colors.divider, backgroundColor: colors.card }]}>
        {thumb?.image ? (
          <Image
            source={{ uri: thumb.image }}
            style={{ width: imageWidth, height: imageWidth / ratio, transform: [{ rotate: `${item.rotate}deg` }] }}
          />
        ) : (
          <Ionicons name="document-outline" size={24} color={colors.divider} />
        )}
        {selected && (
          <View style={[styles.check, { backgroundColor: colors.accent }]}>
            <Ionicons name="checkmark" size={14} color={colors.onAccent} />
          </View>
        )}
      </View>
      <Text variant="small" tone="secondary" numberOfLines={1} style={styles.label}>
        {origin ? `${position} · ${origin}` : position === item.page ? position : `${position} (asıl ${item.page})`}
      </Text>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  frame: { borderWidth: 2, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  check: { position: 'absolute', top: spacing.xs, right: spacing.xs, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  label: { height: CELL_LABEL, lineHeight: CELL_LABEL, textAlign: 'center' },
});
