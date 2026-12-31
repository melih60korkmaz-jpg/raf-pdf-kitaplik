import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '../../components/common/Button';
import { Card } from '../../components/common/Card';
import { Chip } from '../../components/common/Chip';
import { ProgressBar, ProgressRing } from '../../components/common/Progress';
import { Screen } from '../../components/common/Screen';
import { Text } from '../../components/common/Text';
import { BarChart } from '../../components/statistics/BarChart';
import { ForecastText } from '../../components/statistics/ForecastText';
import { ReadingCalendar } from '../../components/statistics/ReadingCalendar';
import { ProCard } from '../../components/pro/ProCard';
import { STATUS_LABELS, STATUS_ORDER } from '../../constants/labels';
import { useLibrary } from '../../features/library/LibraryProvider';
import { usePro } from '../../features/pro/ProProvider';
import { useSettings } from '../../features/settings/SettingsProvider';
import { finishForecast, formatDuration, lastDays, periods, readingSummary, secondsByDay } from '../../features/statistics/reading';
import { summarize } from '../../features/statistics/summary';
import { useResponsive } from '../../hooks/useResponsive';
import { spacing } from '../../theme/tokens';
import type { ReadingSession } from '../../types/models';

const RANGES = {
  week: { label: '7 gün', bars: (s: ReadingSession[], now: number) => lastDays(s, 7, now), labelEvery: 1, daily: true },
  month: { label: '30 gün', bars: (s: ReadingSession[], now: number) => lastDays(s, 30, now), labelEvery: 7, daily: true },
  weeks: { label: 'Hafta', bars: (s: ReadingSession[], now: number) => periods(s, 'week', 12, now), labelEvery: 3, daily: false },
  months: { label: 'Ay', bars: (s: ReadingSession[], now: number) => periods(s, 'month', 12, now), labelEvery: 2, daily: false },
};
type Range = keyof typeof RANGES;

export default function Statistics() {
  const { books, sessions } = useLibrary();
  const { settings } = useSettings();
  const { contentWidth, isTablet } = useResponsive();
  const { pro } = usePro();
  const [range, setRange] = useState<Range>('week');
  const now = Date.now();
  const summary = summarize(books);
  const reading = readingSummary(sessions, books, settings.dailyGoalMinutes, now);
  const goalSeconds = settings.dailyGoalMinutes * 60;
  const { bars, labelEvery, daily } = RANGES[range];
  const performance = [
    ['Hafta', periods(sessions, 'week', 2, now)],
    ['Ay', periods(sessions, 'month', 2, now)],
  ] as const;
  const forecasts = books.flatMap((book) => {
    const forecast = finishForecast(book, sessions, now);
    return forecast ? [{ book, forecast }] : [];
  });
  const perRow = isTablet ? 4 : 2;
  const tileWidth = (contentWidth - spacing.md * (perRow - 1)) / perRow;
  const tiles = [
    { label: 'Toplam kitap', value: String(summary.total) },
    { label: 'Tamamlanan', value: String(summary.completed) },
    { label: 'Okunmakta olan', value: String(summary.reading) },
    { label: 'Toplam okuma', value: formatDuration(reading.totalSeconds) },
    { label: 'Okunan sayfa', value: String(reading.pagesRead) },
    { label: 'Okuma serisi', value: `${reading.streak} gün` },
    { label: 'Günlük ortalama (30 gün)', value: formatDuration(reading.averageSeconds) },
    { label: 'En uzun oturum', value: formatDuration(reading.longestSeconds) },
  ];

  return (
    <Screen>
      <Text variant="largeTitle">İstatistikler</Text>
      <View style={styles.tiles}>
        {tiles.map(({ label, value }) => (
          <Card key={label} style={{ width: tileWidth }}>
            <Text variant="title" adjustsFontSizeToFit numberOfLines={1}>
              {value}
            </Text>
            <Text variant="caption" tone="secondary">
              {label}
            </Text>
          </Card>
        ))}
      </View>

      <Card style={styles.goal}>
        <ProgressRing value={reading.todaySeconds / goalSeconds}>
          <Text variant="title">{Math.floor(reading.todaySeconds / 60)}</Text>
          <Text variant="small" tone="secondary">
            / {settings.dailyGoalMinutes} dk
          </Text>
        </ProgressRing>
        <View style={styles.flex}>
          <Text variant="heading">Günlük hedef</Text>
          <Text variant="caption" tone="secondary">
            {reading.goalDaysThisWeek ? `Son 7 günde ${reading.goalDaysThisWeek} gün hedefine ulaştın.` : 'Son 7 günde hedefe ulaşılan gün yok.'}
          </Text>
        </View>
      </Card>

      <Card style={styles.list}>
        <Text variant="heading">Okuma süresi</Text>
        <View style={styles.row}>
          {(Object.keys(RANGES) as Range[]).filter((key) => pro || key === 'week').map((key) => (
            <Chip key={key} label={RANGES[key].label} selected={range === key} onPress={() => setRange(key)} />
          ))}
        </View>
        <BarChart key={range} bars={bars(sessions, now)} goalSeconds={daily ? goalSeconds : undefined} labelEvery={labelEvery} />
        {performance.map(([unit, [previous, current]]) => (
          <Text key={unit} variant="caption">
            Bu {unit.toLocaleLowerCase('tr-TR')} {formatDuration(current.seconds)}
            <Text variant="caption" tone="secondary">
              {' '}
              · geçen {unit.toLocaleLowerCase('tr-TR')} {formatDuration(previous.seconds)}
            </Text>
          </Text>
        ))}
        <Text variant="small" tone="secondary">
          Yalnızca okuyucuda etkileşim varken geçen süre sayılır; uygulama arka plandayken ölçüm durur.
        </Text>
      </Card>

      {pro ? (
        <Card style={styles.list}>
          <Text variant="heading">Okuma takvimi</Text>
          <ReadingCalendar days={secondsByDay(sessions)} goalSeconds={goalSeconds} />
        </Card>
      ) : (
        <ProCard title="Daha uzun döneme bak" message="30 günlük, haftalık ve aylık grafikler ile okuma takvimi Pro'da. Kayıtların şimdiden tutuluyor; geçtiğinde hepsi görünür." />
      )}

      <Card style={styles.list}>
        <Text variant="heading">Bitiş tahmini</Text>
        {forecasts.map(({ book, forecast }) => (
          <View key={book.id} style={styles.status}>
            <Text>{book.title}</Text>
            <ForecastText forecast={forecast} />
          </View>
        ))}
        {!forecasts.length && (
          <Text variant="caption" tone="secondary">
            Bir kitabı son 14 gün içinde en az iki ayrı gün okuyunca burada tahmini bitişi görünür.
          </Text>
        )}
      </Card>

      <Button label="Okuma geçmişi" icon="time-outline" variant="secondary" onPress={() => router.push('/history')} />

      <Card style={styles.list}>
        <Text variant="heading">En çok okunan</Text>
        <Text variant="caption" tone="secondary">
          {reading.mostRead?.book
            ? `${reading.mostRead.book.title} · ${formatDuration(reading.mostRead.seconds)}`
            : 'Henüz okuma oturumu yok.'}
        </Text>
      </Card>

      <Card style={styles.list}>
        <Text variant="heading">Okuma durumu</Text>
        {STATUS_ORDER.map((status) => (
          <View key={status} style={styles.status}>
            <View style={styles.statusLabel}>
              <Text variant="caption">{STATUS_LABELS[status]}</Text>
              <Text variant="caption" tone="secondary">
                {summary[status]}
              </Text>
            </View>
            <ProgressBar value={summary.total ? summary[status] / summary.total : 0} />
          </View>
        ))}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  list: { gap: spacing.md },
  goal: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  flex: { flex: 1 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  status: { gap: spacing.xs },
  statusLabel: { flexDirection: 'row', justifyContent: 'space-between' },
});
