import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '../../components/common/Button';
import { Card } from '../../components/common/Card';
import { Chip } from '../../components/common/Chip';
import { EmptyState } from '../../components/common/EmptyState';
import { ProgressBar } from '../../components/common/Progress';
import { Sheet } from '../../components/common/Sheet';
import { Text } from '../../components/common/Text';
import { TextDialog } from '../../components/common/TextDialog';
import { CELL_LABEL, CELL_RATIO, PageCell } from '../../components/pdf-tools/PageCell';
import { SaveSheet, type SaveTarget } from '../../components/pdf-tools/SaveSheet';
import { ProCard } from '../../components/pro/ProCard';
import { SplitSheet } from '../../components/pdf-tools/SplitSheet';
import { listChapters } from '../../database/repositories/chapterRepository';
import { useDatabase } from '../../features/library/DatabaseContext';
import { useLibrary } from '../../features/library/LibraryProvider';
import { EngineView } from '../../features/pdf-reader/EngineView';
import { changeOf, estimateBytes, MAX_BYTES, movePages, pagesOf, parseRanges, rotatePages, type PageItem, type Part } from '../../features/pdf-tools/pageList';
import { usePro } from '../../features/pro/ProProvider';
import { ToolCancelled, usePdfTool } from '../../features/pdf-tools/usePdfTool';
import { addOutput, replaceOutput } from '../../services/pdf-tools/saveOutput';
import { availableDiskSpace, bookFileExists, bookFiles, fileUri } from '../../services/storage/bookFiles';
import { sharePdf } from '../../services/storage/share';
import { useTheme } from '../../theme/ThemeProvider';
import { spacing } from '../../theme/tokens';
import type { Book, Chapter } from '../../types/models';
import { formatBytes } from '../../utils/format';

export default function ToolsRoute() {
  const { bookId } = useLocalSearchParams<{ bookId: string }>();
  const book = useLibrary().books.find((item) => item.id === bookId);
  const { pro } = usePro();
  if (!book) return <EmptyState icon="alert-circle-outline" title="Kitap bulunamadı" message="Bu kitap silinmiş olabilir." />;
  if (!pro) {
    return (
      <View style={{ padding: spacing.xl }}>
        <ProCard title="PDF araçları Pro'da" message="Sayfaları döndürebilir, çıkarabilir, sıralayabilir, başka PDF'lerle birleştirebilir ve kitabı bölebilirsin. Asıl dosyan sen istemedikçe değişmez." />
      </View>
    );
  }
  // Dosya değişince ekran yeni dosyayla sıfırdan açılır.
  return <Tools key={book.filePath} book={book} />;
}

type Panel = 'save' | 'split' | 'merge' | 'range' | 'move';
const NONE: ReadonlySet<string> = new Set();

function Tools({ book }: { book: Book }) {
  const db = useDatabase();
  const { books, reload } = useLibrary();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  const tool = usePdfTool();
  const [merged, setMerged] = useState<Book[]>([]);
  const all = [book, ...merged];
  const [items, setItems] = useState<PageItem[] | null>(null);
  const [past, setPast] = useState<PageItem[][]>([]);
  const [work, setWork] = useState<{ label: string; value: number } | null>(null);
  /** Son kaydedilen hâl; sonraki değişiklikler çıkarken sorulur. */
  const [saved, setSaved] = useState<PageItem[] | null>(null);
  const dirty = past.length > 0 && items !== saved;
  usePreventRemove(dirty || !!work, ({ repeat }) => {
    if (work) return;
    Alert.alert('Değişiklikler atılsın mı?', 'Yeni sayfa düzeni henüz kaydedilmedi. Asıl PDF değişmedi.', [
      { text: 'Düzenlemeyi sürdür', style: 'cancel' },
      {
        text: 'At',
        style: 'destructive',
        onPress: () => {
          setSaved(items);
          repeat();
        },
      },
    ]);
  });
  const [selected, setSelected] = useState<ReadonlySet<string>>(NONE);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  useEffect(() => void listChapters(db, book.id).then(setChapters, () => {}), [db, book.id]);

  const { pageCounts, thumbs, requestThumbs, error } = tool;
  // Yeni açılan kaynağın sayfaları sona eklenir.
  const added = useRef(new Set<number>());
  useEffect(() => {
    for (let source = 0; source <= merged.length; source++) {
      const count = pageCounts[source];
      if (!count || added.current.has(source)) continue;
      added.current.add(source);
      if (source > 0) setPast((steps) => [...steps, items ?? []]);
      setItems((current) => [...(current ?? []), ...pagesOf(source, count)]);
    }
  }, [pageCounts, merged.length]);
  useEffect(() => {
    if (error && error.source > 0) Alert.alert('PDF eklenemedi', `${all[error.source]?.title}: ${error.message}`);
  }, [error]);

  const columns = Math.max(3, Math.floor(width / 130));
  const cell = (width - spacing.lg * 2 - spacing.md * (columns - 1)) / columns;
  const rowHeight = cell * CELL_RATIO + CELL_LABEL + spacing.sm;

  const have = useRef(thumbs);
  have.current = thumbs;
  const visible = useRef<PageItem[]>([]);
  const refresh = useCallback(() => {
    const missing = visible.current.filter((item) => !have.current[`${item.source}:${item.page}`]);
    if (missing.length) requestThumbs(missing.map((item) => [item.source, item.page]));
  }, [requestThumbs]);
  const onViewable = useRef(({ viewableItems }: { viewableItems: { item: PageItem }[] }) => {
    visible.current = viewableItems.map((token) => token.item);
    refresh();
  }).current;
  const toggle = useCallback(
    (key: string) =>
      setSelected((current) => {
        const next = new Set(current);
        if (!next.delete(key)) next.add(key);
        return next;
      }),
    [],
  );

  if (error?.source === 0) return <EmptyState icon="alert-circle-outline" title="PDF araçları açılamadı" message={error.message} />;
  if (!bookFileExists(book.filePath)) return <EmptyState icon="alert-circle-outline" title="Dosya yok" message="Bu kitabın PDF dosyası cihazda bulunamadı." />;

  const change = (next: PageItem[], keepSelection = true) => {
    setPast((steps) => [...steps.slice(-49), items!]);
    setItems(next);
    if (!keepSelection) setSelected(NONE);
  };
  const undo = () => {
    setItems(past[past.length - 1]);
    setPast(past.slice(0, -1));
    setSelected(NONE);
  };
  const removeSelected = () => {
    const rest = items!.filter((item) => !selected.has(item.key));
    if (!rest.length) return Alert.alert('En az bir sayfa kalmalı');
    change(rest, false);
  };

  const sizes = all.map((b, i) => ({ size: b.fileSize, pageCount: pageCounts[i] ?? 1 }));
  const sourcesOf = (pages: PageItem[]) =>
    all.map((b, i) => ({ book: b, change: changeOf(pages, i) })).filter((source) => source.change.pages.size > 0);

  /** Hata, vazgeçme ve ilerleme penceresi bütün işlemlerde aynıdır. */
  const run = async (task: () => Promise<void>) => {
    setPanel(null);
    setWork({ label: 'PDF hazırlanıyor', value: 0 });
    // iOS kapanmakta olan panelin üstünde açılan uyarıyı da kapatır; panelin gitmesi beklenir.
    await new Promise((resolve) => setTimeout(resolve, 400));
    try {
      await task();
    } catch (cause) {
      if (!(cause instanceof ToolCancelled)) Alert.alert('İşlem tamamlanamadı', cause instanceof Error ? cause.message : 'Lütfen tekrar deneyin.');
    } finally {
      setWork(null);
    }
  };
  const produce = async (pages: PageItem[], label: string, from = 0, share = 1) => {
    const bytes = estimateBytes(pages, sizes);
    if (bytes > MAX_BYTES) {
      throw new Error(`Bu işlem yaklaşık ${formatBytes(bytes)} PDF'i belleğe almayı gerektiriyor; güvenli sınır ${formatBytes(MAX_BYTES)}. Daha az sayfa seç ya da parça parça ilerle.`);
    }
    // Geçici çıktı ve kitaplıktaki kopyası aynı anda yer tutar.
    if (availableDiskSpace() < bytes * 2.2) throw new Error('Cihazda yeterli boş alan yok.');
    return tool.build(pages, bytes, (value) => setWork({ label, value: from + value * share }));
  };

  const save = (target: SaveTarget, onlySelected: boolean, name: string, withRecords: boolean) => {
    const pages = onlySelected ? items!.filter((item) => selected.has(item.key)) : items!;
    const start = () =>
      run(async () => {
        const file = await produce(pages, 'PDF hazırlanıyor');
        try {
          if (target === 'export') {
            await sharePdf(name, file.uri);
            return setSaved(items);
          }
          if (target === 'replace') {
            // Ekran yeni dosyayla yeniden açılacak.
            setSaved(items);
            await replaceOutput(db, bookFiles, file.uri, sourcesOf(pages), pages.length);
            await reload();
            return Alert.alert('PDF güncellendi', `${pages.length} sayfa kaydedildi.`);
          }
          const created = await addOutput(db, bookFiles, file.uri, { title: name, author: book.author, folderId: book.collectionId }, sourcesOf(pages), withRecords);
          await reload();
          setSaved(items);
          Alert.alert('Yeni kitap eklendi', `"${name}" · ${pages.length} sayfa`, [
            { text: 'Kitabı aç', onPress: () => router.replace({ pathname: '/book/[bookId]', params: { bookId: created.id } }) },
            { text: 'Tamam', style: 'cancel' },
          ]);
        } finally {
          file.remove();
        }
      });
    if (target !== 'replace') return void start();
    if (!pages.some((item) => item.source === 0)) return Alert.alert('Bu kitabın hiç sayfası kalmadı', 'Sonucu yeni kitap olarak ekleyebilirsin.');
    Alert.alert(
      "Asıl PDF değiştirilsin mi?",
      'Bu geri alınamaz. Çıkarılan sayfalardaki notlar, alıntılar, kelimeler ve yer imleri kalan en yakın sayfaya taşınır; o sayfalardaki vurgular silinir.',
      [
        { text: 'Vazgeç', style: 'cancel' },
        { text: 'Değiştir', style: 'destructive', onPress: () => void start() },
      ],
    );
  };

  const split = (parts: Part[]) =>
    run(async () => {
      let count = 0;
      try {
        for (const part of parts) {
          const file = await produce(part.items, `${count + 1} / ${parts.length} · ${part.name}`, count / parts.length, 1 / parts.length);
          try {
            const title = `${book.title} – ${part.name}`;
            await addOutput(db, bookFiles, file.uri, { title, author: book.author, folderId: book.collectionId }, sourcesOf(part.items), true);
            count++;
          } finally {
            file.remove();
          }
        }
        setSaved(items);
        Alert.alert('PDF bölündü', `${count} yeni kitap eklendi.`);
      } catch (cause) {
        if (count) Alert.alert('Bölme yarıda kaldı', `${count} parça eklendi, kalanlar eklenmedi.`);
        throw cause;
      } finally {
        if (count) await reload();
      }
    });

  /** Sayfaları şu an listede olan birleştirilmiş kitaplar. */
  const present = new Set(items?.map((item) => all[item.source].id));
  const hasSelection = selected.size > 0;
  const actions: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; disabled: boolean }[] = [
    { icon: 'refresh', label: 'Döndür', onPress: () => change(rotatePages(items!, selected)), disabled: !hasSelection },
    { icon: 'swap-vertical', label: 'Taşı', onPress: () => setPanel('move'), disabled: !hasSelection },
    { icon: 'trash-outline', label: 'Çıkar', onPress: removeSelected, disabled: !hasSelection },
    { icon: 'arrow-undo', label: 'Geri al', onPress: undo, disabled: !past.length },
    { icon: 'save-outline', label: 'Kaydet', onPress: () => setPanel('save'), disabled: !items },
  ];

  return (
    <View style={styles.flex}>
      <Stack.Screen options={{ headerBackVisible: !work }} />
      <View style={styles.engine}>
        <EngineView
          key={tool.generation}
          ref={tool.engine}
          tool
          sources={all.map((b) => ({ path: b.filePath, size: b.fileSize }))}
          onMessage={tool.receive}
          onFail={tool.fail}
        />
      </View>
      <View style={styles.top}>
        <Text variant="heading" numberOfLines={1}>
          {book.title}
        </Text>
        <Text variant="caption" tone="secondary">
          {items ? `${items.length} sayfa${hasSelection ? ` · ${selected.size} seçili` : ' · seçmek için sayfaya dokun'}` : 'Sayfalar okunuyor…'}
        </Text>
      </View>
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Chip
            label={items && selected.size === items.length ? 'Seçimi kaldır' : 'Tümünü seç'}
            selected={false}
            onPress={() => items && setSelected(selected.size === items.length ? NONE : new Set(items.map((item) => item.key)))}
          />
          <Chip label="Aralık seç" selected={false} onPress={() => items && setPanel('range')} />
          <Chip label="PDF birleştir" selected={false} onPress={() => items && setPanel('merge')} />
          <Chip label="Böl" selected={false} onPress={() => items && setPanel('split')} />
          <Chip label="Asıl PDF'i paylaş" selected={false} onPress={() => void sharePdf(book.title, fileUri(book.filePath)).catch(() => Alert.alert('Paylaşılamadı'))} />
        </ScrollView>
      </View>
      {items ? (
        <FlatList
          key={columns}
          data={items}
          numColumns={columns}
          keyExtractor={(item) => item.key}
          getItemLayout={(_, index) => ({ length: rowHeight, offset: rowHeight * index, index })}
          onViewableItemsChanged={onViewable}
          viewabilityConfig={VIEWABILITY}
          initialNumToRender={12}
          windowSize={5}
          columnWrapperStyle={styles.columns}
          contentContainerStyle={styles.grid}
          renderItem={({ item, index }) => (
            <PageCell
              item={item}
              position={index + 1}
              width={cell}
              thumb={thumbs[`${item.source}:${item.page}`]}
              selected={selected.has(item.key)}
              origin={item.source ? merged[item.source - 1]?.title : undefined}
              onPress={toggle}
            />
          )}
        />
      ) : (
        <ActivityIndicator style={styles.flex} color={colors.accent} />
      )}
      <View style={[styles.bar, { paddingBottom: bottom + spacing.sm, borderColor: colors.divider, backgroundColor: colors.card }]}>
        {actions.map(({ icon, label, onPress, disabled }) => (
          <Pressable
            key={label}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={onPress}
            style={({ pressed }) => [styles.action, { opacity: disabled ? 0.35 : pressed ? 0.6 : 1 }]}>
            <Ionicons name={icon} size={22} color={colors.text} />
            <Text variant="small">{label}</Text>
          </Pressable>
        ))}
      </View>

      {panel === 'range' && (
        <TextDialog
          title="Sayfa aralığı seç"
          label="Örnek: 1-5, 8, 12-"
          submitLabel="Seç"
          maxLength={200}
          validate={(value) => (parseRanges(value, items!.length) ? null : `1 ile ${items!.length} arasında yaz. Örnek: 1-5, 8, 12-`)}
          onSubmit={(value) => setSelected(new Set(parseRanges(value, items!.length)!.map((n) => items![n - 1].key)))}
          onClose={() => setPanel(null)}
        />
      )}
      {panel === 'move' && (
        <TextDialog
          title={`${selected.size} sayfayı taşı`}
          label="Yeni sıra numarası"
          submitLabel="Taşı"
          numeric
          maxLength={6}
          validate={(value) => (+value >= 1 && +value <= items!.length ? null : `1 ile ${items!.length} arasında olmalı`)}
          onSubmit={(value) => change(movePages(items!, selected, +value))}
          onClose={() => setPanel(null)}
        />
      )}
      {panel === 'merge' && (
        <Sheet title="Sona eklenecek PDF" onClose={() => setPanel(null)}>
          <FlatList
            data={books.filter((b) => b.id !== book.id && !present.has(b.id) && bookFileExists(b.filePath))}
            keyExtractor={(b) => b.id}
            ListEmptyComponent={<Text tone="secondary">Birleştirmek için kitaplığında başka PDF olmalı.</Text>}
            renderItem={({ item }) => (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setPanel(null);
                  const known = merged.findIndex((b) => b.id === item.id) + 1;
                  if (!known) setMerged([...merged, item]);
                  // Geri alınmış birleştirme: dosya zaten açık.
                  else if (pageCounts[known]) change([...items!, ...pagesOf(known, pageCounts[known])]);
                }}
                style={[styles.option, { borderColor: colors.divider }]}>
                <Text style={styles.flex} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text variant="caption" tone="secondary">
                  {item.pageCount ? `${item.pageCount} sayfa` : formatBytes(item.fileSize)}
                </Text>
              </Pressable>
            )}
          />
        </Sheet>
      )}
      {panel === 'split' && <SplitSheet items={items!} selected={selected} chapters={chapters} onSplit={split} onClose={() => setPanel(null)} />}
      {panel === 'save' && (
        <SaveSheet
          total={items!.length}
          selected={selected.size}
          initialName={merged.length ? `${book.title} (birleşik)` : `${book.title} (kopya)`}
          onSave={save}
          onClose={() => setPanel(null)}
        />
      )}
      {work && (
        <View style={styles.backdrop}>
          <Card style={styles.work}>
            <Text variant="heading">{work.label}</Text>
            <ProgressBar value={work.value} />
            <Text variant="caption" tone="secondary">
              Büyük dosyalarda birkaç dakika sürebilir. Uygulamayı kapatma.
            </Text>
            <Button label="Vazgeç" variant="secondary" onPress={tool.cancel} />
          </Card>
        </View>
      )}
    </View>
  );
}

const VIEWABILITY = { itemVisiblePercentThreshold: 1, minimumViewTime: 80 };

const styles = StyleSheet.create({
  flex: { flex: 1 },
  engine: { position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' },
  top: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  chips: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  grid: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
  columns: { gap: spacing.md, marginBottom: spacing.sm },
  bar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.sm },
  action: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: 2 },
  option: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
  backdrop: { ...StyleSheet.absoluteFill, justifyContent: 'center', padding: spacing.xl, backgroundColor: 'rgba(0,0,0,0.45)' },
  work: { gap: spacing.md, width: '100%', maxWidth: 420, alignSelf: 'center' },
});
