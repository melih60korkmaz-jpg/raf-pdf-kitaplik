import { useEffect, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import type { useReadingTimer } from '../../features/timer/useReadingTimer';
import { formatDuration } from '../../features/statistics/reading';
import { MIN_SESSION } from '../../features/statistics/sessionTracker';
import { clock, elapsedOf, MAX_MINUTES, PRESETS, remainingOf, type Timer } from '../../features/timer/timer';
import { useTheme } from '../../theme/ThemeProvider';
import { radius, spacing } from '../../theme/tokens';
import { Button } from '../common/Button';
import { Chip } from '../common/Chip';
import { ProgressRing } from '../common/Progress';
import { Sheet } from '../common/Sheet';
import { Text } from '../common/Text';

/** Sayaç işlerken bileşeni saniyede bir yeniler. */
export function useTick(timer: Timer | null): number {
  const [now, setNow] = useState(Date.now());
  const running = timer?.since != null;
  useEffect(() => {
    setNow(Date.now());
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running, timer]);
  return now;
}

export function TimerSheet({ store, onClose }: { store: ReturnType<typeof useReadingTimer>; onClose: () => void }) {
  return (
    <Sheet title="Okuma zamanlayıcısı" onClose={onClose}>
      {store.timer ? <Running store={store} timer={store.timer} onClose={onClose} /> : <Setup onStart={(minutes) => { store.begin(minutes); onClose(); }} />}
    </Sheet>
  );
}

function Setup({ onStart }: { onStart: (minutes: number) => void }) {
  const { colors } = useTheme();
  const [minutes, setMinutes] = useState('25');
  const value = Number(minutes);
  const valid = Number.isInteger(value) && value >= 1 && value <= MAX_MINUTES;
  return (
    <View style={styles.block}>
      <View style={styles.chips}>
        {PRESETS.map((preset) => (
          <Chip key={preset} label={`${preset} dk`} selected={value === preset} onPress={() => setMinutes(String(preset))} />
        ))}
      </View>
      <View style={styles.row}>
        <Text style={styles.flex}>Özel süre (dakika)</Text>
        <TextInput
          accessibilityLabel="Özel süre"
          keyboardType="number-pad"
          maxLength={3}
          value={minutes}
          onChangeText={setMinutes}
          style={[styles.input, { color: colors.text, borderColor: colors.divider, backgroundColor: colors.card }]}
        />
      </View>
      <Text variant="small" tone={valid ? 'secondary' : 'danger'}>
        {valid
          ? 'Uygulamadan veya kitaptan çıkınca sayaç durur, dönünce sürer. Okuman istatistiklere yazılır.'
          : `1 ile ${MAX_MINUTES} arasında bir dakika yaz.`}
      </Text>
      <Button label="Başlat" icon="play" disabled={!valid} onPress={() => onStart(value)} />
    </View>
  );
}

function Running({ store, timer, onClose }: { store: ReturnType<typeof useReadingTimer>; timer: Timer; onClose: () => void }) {
  const now = useTick(timer);
  const paused = timer.since === null;
  return (
    <View style={[styles.block, styles.center]}>
      <ProgressRing size={150} value={elapsedOf(timer, now) / timer.target}>
        <Text variant="title">{clock(remainingOf(timer, now))}</Text>
        <Text variant="small" tone="secondary">
          {paused ? 'duraklatıldı' : 'kaldı'}
        </Text>
      </ProgressRing>
      <View style={styles.row}>
        <View style={styles.flex}>
          <Button
            label={paused ? 'Devam et' : 'Duraklat'}
            icon={paused ? 'play' : 'pause'}
            variant="secondary"
            onPress={() => {
              if (!paused) return store.pause();
              store.resume();
              onClose();
            }}
          />
        </View>
        <View style={styles.flex}>
          <Button label="Bitir" icon="stop" onPress={() => { onClose(); store.finish(); }} />
        </View>
      </View>
    </View>
  );
}

export function TimerSummarySheet({ store }: { store: ReturnType<typeof useReadingTimer> }) {
  const { summary } = store;
  if (!summary) return null;
  return (
    <Sheet title={summary.reached ? 'Süre doldu' : 'Oturum bitti'} onClose={store.closeSummary}>
      <View style={styles.block}>
        <View style={styles.row}>
          <View style={[styles.flex, styles.center]}>
            <Text variant="largeTitle">{formatDuration(summary.seconds)}</Text>
            <Text variant="caption" tone="secondary">
              okudun
            </Text>
          </View>
          <View style={[styles.flex, styles.center]}>
            <Text variant="largeTitle">{summary.pages}</Text>
            <Text variant="caption" tone="secondary">
              sayfa
            </Text>
          </View>
        </View>
        <Text variant="small" tone="secondary" style={styles.note}>
          {summary.seconds * 1000 < MIN_SESSION ? '10 saniyeden kısa okumalar istatistiğe yazılmaz.' : 'İstatistiklerine eklendi.'}
        </Text>
        <Button label="Okumaya dön" onPress={store.closeSummary} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  block: { gap: spacing.lg, paddingBottom: spacing.md },
  center: { alignItems: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, alignSelf: 'stretch' },
  input: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, fontSize: 16, width: 90, textAlign: 'center' },
  note: { textAlign: 'center' },
});
