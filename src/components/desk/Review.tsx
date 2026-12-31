import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { listChapters } from '../../database/repositories/chapterRepository';
import { listRecords, saveRecord } from '../../database/repositories/deskRepository';
import { parseDate, shortDate } from '../../features/desk/desk';
import { reportError } from '../../features/desk/useRecords';
import { useDatabase } from '../../features/library/DatabaseContext';
import { useLibrary } from '../../features/library/LibraryProvider';
import { useResponsive } from '../../hooks/useResponsive';
import { useTheme } from '../../theme/ThemeProvider';
import { radius, spacing } from '../../theme/tokens';
import type { Book, BookReview } from '../../types/models';
import { Chip } from '../common/Chip';
import { Text } from '../common/Text';

const REREAD = [['yes', 'Evet'], ['maybe', 'Belki'], ['no', 'Hayır']] as const;

export function Review({ book }: { book: Book }) {
  const db = useDatabase();
  const [loaded, setLoaded] = useState<{ review: BookReview; chapters: string[] } | null>(null);
  useEffect(() => {
    Promise.all([listRecords(db, 'reviews', book.id), listChapters(db, book.id)]).then(([[review], chapters]) => {
      const now = Date.now();
      setLoaded({
        // Kitap başına tek değerlendirme: kimliği kitabınkidir.
        review: review ?? { id: book.id, bookId: book.id, rating: 0, comment: '', strengths: '', weaknesses: '', favoriteChapter: '', reread: null, createdAt: now, updatedAt: now },
        chapters: [...new Set(chapters.filter((c) => c.depth === 0).map((c) => c.title))].slice(0, 40),
      });
    }, reportError);
  }, [db, book.id]);
  return loaded && <ReviewForm book={book} initial={loaded.review} chapters={loaded.chapters} />;
}

/** Ayrı bir kaydet düğmesi yoktur: her değişiklik kendiliğinden yazılır. */
function ReviewForm({ book, initial, chapters }: { book: Book; initial: BookReview; chapters: string[] }) {
  const db = useDatabase();
  const { update } = useLibrary();
  const { colors } = useTheme();
  const { padding } = useResponsive();
  const [review, setReview] = useState(initial);
  const [status, setStatus] = useState('Yazdıkların kendiliğinden kaydedilir ve yalnızca bu cihazda durur.');
  const [date, setDate] = useState(book.completedAt ? shortDate(book.completedAt) : '');
  const pending = useRef<BookReview | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const record = pending.current;
    pending.current = null;
    if (record) saveRecord(db, 'reviews', record).then(() => setStatus('Kaydedildi.'), reportError);
  }, [db]);
  useEffect(() => flush, [flush]);
  const change = (changes: Partial<BookReview>) => {
    const next = { ...review, ...changes, updatedAt: Date.now() };
    setReview(next);
    pending.current = next;
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 500);
  };

  const completedAt = parseDate(date);
  const input = [styles.input, { color: colors.text, borderColor: colors.divider, backgroundColor: colors.card }];
  const area = (key: 'comment' | 'strengths' | 'weaknesses', label: string) => (
    <View style={styles.field}>
      <Text variant="heading">{label}</Text>
      <TextInput accessibilityLabel={label} multiline maxLength={20000} value={review[key]} onChangeText={(value) => change({ [key]: value })} style={[input, styles.area]} />
    </View>
  );

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.content, { padding, paddingBottom: spacing.xxl * 2 }]}>
      <View style={styles.stars}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable
            key={n}
            accessibilityRole="button"
            accessibilityLabel={`${n} yıldız`}
            accessibilityState={{ selected: review.rating === n }}
            onPress={() => change({ rating: review.rating === n ? 0 : n })}
            style={styles.star}>
            <Ionicons name={n <= review.rating ? 'star' : 'star-outline'} size={34} color={colors.accent} />
          </Pressable>
        ))}
      </View>
      <Text variant="caption" tone="secondary" style={styles.center}>
        {status}
      </Text>
      {area('comment', 'Yorumun')}
      {area('strengths', 'Güçlü yönleri')}
      {area('weaknesses', 'Zayıf yönleri')}
      <View style={styles.field}>
        <Text variant="heading">En beğendiğin bölüm</Text>
        <TextInput accessibilityLabel="En beğendiğin bölüm" maxLength={200} value={review.favoriteChapter} onChangeText={(favoriteChapter) => change({ favoriteChapter })} style={input} />
        {chapters.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
            {chapters.map((title) => (
              <Chip key={title} label={title} selected={review.favoriteChapter === title} onPress={() => change({ favoriteChapter: title })} />
            ))}
          </ScrollView>
        )}
      </View>
      <View style={styles.field}>
        <Text variant="heading">Tekrar okur musun?</Text>
        <View style={styles.row}>
          {REREAD.map(([value, label]) => (
            <Chip key={value} label={label} selected={review.reread === value} onPress={() => change({ reread: review.reread === value ? null : value })} />
          ))}
        </View>
      </View>
      <View style={styles.field}>
        <Text variant="heading">Bitirdiğin tarih</Text>
        <TextInput
          accessibilityLabel="Bitirdiğin tarih"
          placeholder="GG.AA.YYYY"
          placeholderTextColor={colors.textSecondary}
          keyboardType="numbers-and-punctuation"
          maxLength={10}
          value={date}
          onChangeText={(value) => {
            setDate(value);
            const time = parseDate(value);
            if (time) update(book.id, { readingStatus: 'completed', completedAt: time }).then(() => setStatus('Kaydedildi.'), reportError);
          }}
          style={input}
        />
        <Text variant="caption" tone={date && !completedAt ? 'danger' : 'secondary'}>
          {date && !completedAt
            ? 'Bugünden ileri olmayan bir tarih yaz. Örnek: 05.03.2026'
            : 'Tarih girince kitap “Tamamlandı” olarak işaretlenir.'}
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', gap: spacing.lg },
  stars: { flexDirection: 'row', justifyContent: 'center' },
  star: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
  field: { gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm },
  input: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, fontSize: 16 },
  area: { minHeight: 96, textAlignVertical: 'top' },
});
