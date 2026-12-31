import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { useLibrary } from '../../features/library/LibraryProvider';
import { useSettings } from '../../features/settings/SettingsProvider';
import { ORIGINAL_THEME, READING_THEMES, resolveTheme, type ReadingTheme } from '../../services/pdf/readingTheme';
import { useTheme } from '../../theme/ThemeProvider';
import { radius, spacing } from '../../theme/tokens';
import type { Book } from '../../types/models';
import { createId } from '../../utils/format';
import { Button } from '../common/Button';
import { Text } from '../common/Text';
import { ThemeEditor } from './ThemeEditor';

const CARD_WIDTH = 92;

const reportError = () => Alert.alert('Tema kaydedilemedi', 'Lütfen tekrar deneyin.');

/** Okuma temaları. `book` verilirse seçim yalnızca o kitaba da uygulanabilir; verilmezse genel tema seçilir. */
export function ReadingThemePanel({ book }: { book?: Book }) {
  const { themes, saveTheme, removeTheme, update } = useLibrary();
  const { settings, updateSetting } = useSettings();
  const { colors } = useTheme();
  const [editing, setEditing] = useState<ReadingTheme | 'new' | null>(null);

  const all = [...READING_THEMES, ...themes];
  const own = !!book?.readingTheme && all.some((t) => t.id === book.readingTheme);
  const active = resolveTheme(all, book?.readingTheme ?? null, settings.readingTheme);

  // Panel, seçili tema görünür biçimde açılır.
  const [offset] = useState({ x: Math.max(0, all.indexOf(active) - 1) * (CARD_WIDTH + spacing.sm), y: 0 });

  const choose = (id: string) => {
    if (own) update(book!.id, { readingTheme: id }).catch(reportError);
    else updateSetting('readingTheme', id);
  };
  const setOwn = (value: boolean) => void update(book!.id, { readingTheme: value ? active.id : null }).catch(reportError);
  const reset = () => {
    if (book?.readingTheme) update(book.id, { readingTheme: null }).catch(reportError);
    updateSetting('readingTheme', ORIGINAL_THEME);
  };
  const remove = (theme: ReadingTheme) =>
    Alert.alert('Temayı sil', `"${theme.name}" silinecek. Bu temayı kullanan kitaplar genel temaya döner.`, [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: () => {
          removeTheme(theme.id)
            .then(() => {
              if (settings.readingTheme === theme.id) updateSetting('readingTheme', ORIGINAL_THEME);
              setEditing(null);
            })
            .catch(reportError);
        },
      },
    ]);

  if (editing) {
    return (
      <ThemeEditor
        initial={editing === 'new' ? { id: '', name: '', background: active.background, text: active.text } : editing}
        onCancel={() => setEditing(null)}
        onDelete={editing === 'new' ? undefined : () => remove(editing)}
        onSave={(theme) => {
          const id = theme.id || createId();
          saveTheme({ ...theme, id, custom: true })
            .then(() => {
              choose(id);
              setEditing(null);
            })
            .catch(reportError);
        }}
      />
    );
  }

  return (
    <View style={styles.all}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentOffset={offset}
        contentContainerStyle={styles.cards}>
        {all.map((theme) => (
          <ThemeCard key={theme.id} theme={theme} selected={theme.id === active.id} onPress={() => choose(theme.id)} />
        ))}
        <Pressable accessibilityRole="button" accessibilityLabel="Yeni tema oluştur" onPress={() => setEditing('new')} style={styles.card}>
          <View style={[styles.preview, styles.add, { borderColor: colors.divider }]}>
            <Ionicons name="add" size={26} color={colors.accent} />
          </View>
          <Text variant="small" style={styles.name}>
            Yeni tema
          </Text>
        </Pressable>
      </ScrollView>
      {active.custom && <Button variant="secondary" label={`"${active.name}" temasını düzenle`} onPress={() => setEditing(active)} />}
      {book && (
        <View style={styles.row}>
          <Text style={styles.flex}>Yalnızca bu kitapta kullan</Text>
          <Switch value={own} onValueChange={setOwn} trackColor={{ true: colors.accent }} accessibilityLabel="Yalnızca bu kitapta kullan" />
        </View>
      )}
      {(active.id !== ORIGINAL_THEME || own) && (
        <Pressable accessibilityRole="button" onPress={reset} style={styles.reset}>
          <Text tone="accent">Varsayılana dön: özgün PDF renkleri</Text>
        </Pressable>
      )}
    </View>
  );
}

function ThemeCard({ theme, selected, onPress }: { theme: ReadingTheme; selected: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${theme.name} teması`}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <View style={[styles.ring, { borderColor: selected ? colors.accent : 'transparent' }]}>
        <View style={[styles.preview, { backgroundColor: theme.background, borderColor: selected ? 'transparent' : colors.divider }]}>
          <Text variant="title" style={{ color: theme.text }}>
            Aa
          </Text>
          {[1, 0.82, 0.92].map((width) => (
            <View key={width} style={[styles.line, { backgroundColor: theme.text, width: `${width * 100}%` }]} />
          ))}
          {selected && <Ionicons name="checkmark-circle" size={18} color={colors.accent} style={styles.check} />}
        </View>
      </View>
      <Text variant="small" numberOfLines={1} tone={selected ? 'accent' : 'primary'} style={styles.name}>
        {theme.name}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  all: { gap: spacing.sm, paddingBottom: spacing.sm },
  cards: { gap: spacing.sm, paddingVertical: spacing.xs },
  card: { width: CARD_WIDTH, gap: spacing.xs },
  pressed: { opacity: 0.7 },
  ring: { borderWidth: 2, borderRadius: radius.md + 4, padding: 2 },
  preview: { height: 104, borderRadius: radius.md, borderWidth: 1, padding: spacing.md, gap: 6 },
  add: { margin: 4, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  line: { height: 2, borderRadius: 1, opacity: 0.55 },
  check: { position: 'absolute', right: 6, top: 6 },
  name: { textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: spacing.sm },
  reset: { minHeight: 44, justifyContent: 'center' },
});
