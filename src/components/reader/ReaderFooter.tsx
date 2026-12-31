import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { chapterAt, type ChapterProgress } from '../../features/chapters/chapters';
import { percent } from '../../features/pdf-reader/scrub';
import { spacing } from '../../theme/tokens';
import { IconButton } from '../common/IconButton';
import { Text } from '../common/Text';
import { ProgressSlider } from './ProgressSlider';

interface Props {
  page: number;
  pageCount: number;
  /** Kitap ilerlemesi, 0–1. */
  progress: number;
  chapters: ChapterProgress[];
  chapter: ChapterProgress | null;
  onGoTo: (page: number) => void;
  onPrevious: () => void;
  onNext: () => void;
  onJump: () => void;
  onChapters: () => void;
  onView: () => void;
  /** Verilirse yatay okumadır: sayfa düğmelerinin yerini bölüm düğmeleri alır. */
  onChapter?: (delta: 1 | -1) => void;
}

/** Okuyucunun alt araç çubuğu: bölüm, sürüklenebilir ilerleme ve sayfa düğmeleri. */
export function ReaderFooter(props: Props) {
  const { page, pageCount, progress, chapters, chapter, onGoTo } = props;
  const compact = useWindowDimensions().height < 500;
  const count = pageCount || 1;
  const slider = (
    <ProgressSlider page={page} pageCount={count} onChange={onGoTo} chapterName={(p) => chapterAt(chapters, p)?.title ?? null} />
  );
  const list = <IconButton icon="list" label="Bölümler" onPress={props.onChapters} />;
  const view = <IconButton icon="text" label="Görünüm" onPress={props.onView} />;
  const before = props.onChapter ? (
    <IconButton icon="play-skip-back-outline" label="Önceki bölüm" onPress={() => props.onChapter!(-1)} />
  ) : (
    <>
      <IconButton icon="play-skip-back-outline" label="İlk sayfa" onPress={() => onGoTo(1)} />
      <IconButton icon="chevron-back" label="Önceki sayfa" onPress={props.onPrevious} />
    </>
  );
  const after = props.onChapter ? (
    <IconButton icon="play-skip-forward-outline" label="Sonraki bölüm" onPress={() => props.onChapter!(1)} />
  ) : (
    <>
      <IconButton icon="chevron-forward" label="Sonraki sayfa" onPress={props.onNext} />
      <IconButton icon="play-skip-forward-outline" label="Son sayfa" onPress={() => onGoTo(count)} />
    </>
  );
  const label = (
    <Pressable accessibilityRole="button" accessibilityLabel="Sayfaya git" onPress={props.onJump} style={compact ? styles.pageCompact : styles.page}>
      <Text variant="heading" numberOfLines={1} adjustsFontSizeToFit>
        {page} / {pageCount || '…'}
      </Text>
      <Text variant="small" tone="secondary" numberOfLines={1}>
        Kitap {percent(progress)}
        {compact && chapter ? ` · Bölüm ${percent(chapter.progress)}` : ''}
      </Text>
    </Pressable>
  );

  // Telefon yatayken yükseklik kısıtlıdır: her şey tek satıra sığar.
  if (compact) {
    return (
      <View style={styles.row}>
        {list}
        {before}
        <View style={styles.flex}>{slider}</View>
        {label}
        {after}
        {view}
      </View>
    );
  }
  return (
    <View>
      <View style={styles.row}>
        {list}
        <Pressable accessibilityRole="button" accessibilityLabel="Bölüm ilerlemesi" onPress={props.onChapters} style={styles.chapter}>
          <Text variant="caption" numberOfLines={1} style={styles.shrink}>
            {chapter ? chapter.title : chapters.length ? 'İlk bölümden önce' : 'Bölüm işaretlenmemiş'}
          </Text>
          {chapter && (
            <Text variant="caption" tone="accent">
              {percent(chapter.progress)}
            </Text>
          )}
        </Pressable>
        {view}
      </View>
      {slider}
      <View style={styles.row}>
        {before}
        {label}
        {after}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
  pageCompact: { minWidth: 140, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  shrink: { flexShrink: 1 },
  chapter: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  page: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
});
