import { useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';

import type { ChapterProgress } from '../../features/chapters/chapters';
import type { ChaptersStore } from '../../features/chapters/useChapters';
import { percent } from '../../features/pdf-reader/scrub';
import { useTheme } from '../../theme/ThemeProvider';
import { radius, spacing } from '../../theme/tokens';
import { Button } from '../common/Button';
import { IconButton } from '../common/IconButton';
import { ProgressBar } from '../common/Progress';
import { Text } from '../common/Text';

interface Props {
  store: ChaptersStore;
  page: number;
  pageCount: number;
  /** Kitap ilerlemesi, 0–1. */
  progress: number;
  current: ChapterProgress | null;
  onOpenPage: (page: number, title: string) => void;
}

interface Draft {
  id: string | null;
  title: string;
  page: string;
}

/** Bölüm listesi: her bölümün sayfa aralığı ve okunan sayfaları; ekleme, düzenleme, silme. */
export function ChaptersPanel({ store, page, pageCount, progress, current, onOpenPage }: Props) {
  const { colors } = useTheme();
  const { chapters } = store;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (draft) {
    const close = () => {
      setDraft(null);
      setError(null);
    };
    const save = () => {
      const title = draft.title.trim();
      const start = Number(draft.page);
      if (!title) return setError('Bölüm adını yaz.');
      if (!/^\d+$/.test(draft.page.trim()) || start < 1 || start > pageCount) return setError(`Başlangıç sayfası 1 ile ${pageCount} arasında olmalı.`);
      if (draft.id) store.edit(draft.id, title, start);
      else store.add(title, start);
      close();
    };
    const input = [styles.input, { color: colors.text, borderColor: colors.divider, backgroundColor: colors.card }];
    return (
      <View style={styles.form}>
        <TextInput
          accessibilityLabel="Bölüm adı"
          placeholder="Bölüm adı"
          placeholderTextColor={colors.textSecondary}
          maxLength={120}
          value={draft.title}
          onChangeText={(title) => setDraft({ ...draft, title })}
          style={input}
        />
        <TextInput
          accessibilityLabel="Başlangıç sayfası"
          placeholder="Başlangıç sayfası"
          placeholderTextColor={colors.textSecondary}
          keyboardType="number-pad"
          maxLength={6}
          value={draft.page}
          onChangeText={(value) => setDraft({ ...draft, page: value })}
          style={input}
        />
        <Text variant="caption" tone={error ? 'danger' : 'secondary'}>
          {error ?? 'Bölüm, sıradaki bölümün başladığı yerde biter.'}
        </Text>
        <View style={styles.actions}>
          <View style={styles.flex}>
            <Button label="Vazgeç" variant="secondary" onPress={close} />
          </View>
          <View style={styles.flex}>
            <Button label="Kaydet" onPress={save} />
          </View>
        </View>
      </View>
    );
  }

  const confirmRemove = (chapter: ChapterProgress) =>
    Alert.alert('Bölüm silinsin mi?', `"${chapter.title}" listeden kalkar. Kitabın sayfaları ve notların etkilenmez.`, [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Sil', style: 'destructive', onPress: () => store.remove(chapter.id) },
    ]);

  return (
    <FlatList
      style={styles.list}
      data={chapters}
      keyExtractor={(chapter) => chapter.id}
      initialNumToRender={20}
      ListHeaderComponent={
        <View style={styles.header}>
          <View style={styles.line}>
            <Text variant="heading">Kitap ilerlemesi</Text>
            <Text variant="heading" tone="accent">
              {percent(progress)}
            </Text>
          </View>
          <ProgressBar value={progress} />
          <Button
            variant="secondary"
            icon="add"
            label={`${page}. sayfayı bölüm başı yap`}
            onPress={() => setDraft({ id: null, title: `${chapters.filter((c) => c.startPage < page).length + 1}. Bölüm`, page: String(page) })}
          />
        </View>
      }
      ListEmptyComponent={
        <Text tone="secondary" style={styles.empty}>
          Bu PDF’in kendi içindekiler listesi yok. Bölümün başladığı sayfada yukarıdaki düğmeye dokunarak bölümleri kendin işaretleyebilirsin.
        </Text>
      }
      renderItem={({ item }) => {
        const selected = item.id === current?.id;
        return (
          <View style={[styles.row, { borderColor: colors.divider, paddingLeft: item.depth * spacing.lg }]}>
            <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={() => onOpenPage(item.startPage, item.title)} style={styles.body}>
              <View style={styles.line}>
                <Text numberOfLines={2} tone={selected ? 'accent' : 'primary'} style={styles.flex}>
                  {item.title}
                </Text>
                <Text variant="caption" tone="secondary">
                  {percent(item.progress)}
                </Text>
              </View>
              <ProgressBar value={item.progress} />
              <Text variant="small" tone="secondary">
                Sayfa {item.startPage === item.endPage ? item.startPage : `${item.startPage}–${item.endPage}`} · {item.pagesRead}/{item.pageTotal} sayfa okundu
              </Text>
            </Pressable>
            <IconButton icon="create-outline" label={`${item.title}: düzenle`} onPress={() => setDraft({ id: item.id, title: item.title, page: String(item.startPage) })} />
            <IconButton icon="trash-outline" label={`${item.title}: sil`} onPress={() => confirmRemove(item)} />
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { flexGrow: 0, flexShrink: 1 },
  header: { gap: spacing.md, paddingBottom: spacing.md },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  empty: { textAlign: 'center', paddingVertical: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth },
  body: { flex: 1, gap: spacing.xs, paddingVertical: spacing.md },
  form: { gap: spacing.md, paddingBottom: spacing.md },
  input: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, fontSize: 16 },
  actions: { flexDirection: 'row', gap: spacing.md },
});
