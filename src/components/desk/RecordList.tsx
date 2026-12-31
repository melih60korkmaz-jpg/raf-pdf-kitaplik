import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactElement, ReactNode } from 'react';
import { FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { HIGHLIGHT_COLORS } from '../../constants/colors';
import { MAX_CONTENT_WIDTH, useResponsive } from '../../hooks/useResponsive';
import { useTheme } from '../../theme/ThemeProvider';
import { radius, spacing } from '../../theme/tokens';
import type { HighlightColor } from '../../types/models';
import { Text } from '../common/Text';

interface ListProps<T> {
  items: T[] | null;
  header?: ReactNode;
  empty: string;
  renderItem: (item: T) => ReactElement;
}

/** Kitap Masası listelerinin ortak iskeleti. */
export function RecordList<T extends { id: string }>({ items, header, empty, renderItem }: ListProps<T>) {
  const { padding } = useResponsive();
  return (
    <FlatList
      data={items ?? []}
      keyExtractor={(item) => item.id}
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={[styles.content, { padding, paddingBottom: spacing.xxl * 2 }]}
      ListHeaderComponent={header ? <View style={styles.header}>{header}</View> : undefined}
      ListEmptyComponent={
        items ? (
          <Text tone="secondary" style={styles.empty}>
            {empty}
          </Text>
        ) : undefined
      }
      renderItem={({ item }) => renderItem(item)}
    />
  );
}

export function SearchField({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.search, { backgroundColor: colors.card, borderColor: colors.divider }]}>
      <Ionicons name="search" size={18} color={colors.textSecondary} />
      <TextInput
        accessibilityLabel={label}
        placeholder={label}
        placeholderTextColor={colors.textSecondary}
        value={value}
        onChangeText={onChange}
        autoCorrect={false}
        clearButtonMode="while-editing"
        style={[styles.input, { color: colors.text }]}
      />
    </View>
  );
}

interface CardProps {
  color?: HighlightColor | null;
  /** Sayfa ve bölüm satırı; dokununca sayfa açılır. */
  place: string;
  onOpen: () => void;
  onEdit: () => void;
  favorite?: { value: boolean; onToggle: () => void };
  children: ReactNode;
}

/** Tek kayıt kartı: gövdeye dokununca PDF sayfası, kaleme dokununca düzenleme açılır. */
export function RecordCard({ color, place, onOpen, onEdit, favorite, children }: CardProps) {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.divider }]}>
      {color && <View style={[styles.stripe, { backgroundColor: HIGHLIGHT_COLORS[color] }]} />}
      <Pressable accessibilityRole="button" onPress={onOpen} style={({ pressed }) => [styles.body, pressed && styles.pressed]}>
        {children}
      </Pressable>
      <View style={styles.footer}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${place}: sayfayı aç`} onPress={onOpen} style={styles.place}>
          <Text variant="small" tone="accent" numberOfLines={1}>
            {place}
          </Text>
        </Pressable>
        {favorite && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={favorite.value ? 'Favorilerden çıkar' : 'Favorilere ekle'}
            onPress={favorite.onToggle}
            style={styles.action}>
            <Ionicons name={favorite.value ? 'heart' : 'heart-outline'} size={20} color={favorite.value ? colors.accent : colors.textSecondary} />
          </Pressable>
        )}
        <Pressable accessibilityRole="button" accessibilityLabel="Düzenle" onPress={onEdit} style={styles.action}>
          <Ionicons name="create-outline" size={20} color={colors.textSecondary} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', gap: spacing.md },
  header: { gap: spacing.md },
  empty: { textAlign: 'center', paddingVertical: spacing.xxl },
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: spacing.md },
  input: { flex: 1, minHeight: 44, fontSize: 16 },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, overflow: 'hidden' },
  stripe: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 5 },
  body: { padding: spacing.lg, paddingBottom: spacing.xs, gap: spacing.sm },
  pressed: { opacity: 0.7 },
  footer: { flexDirection: 'row', alignItems: 'center', paddingLeft: spacing.lg, paddingRight: spacing.xs },
  place: { flex: 1, minHeight: 44, justifyContent: 'center' },
  action: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
