import { ActivityIndicator, Image, Pressable, StyleSheet, View } from 'react-native';

import { neuralReady } from '../../features/audio/neuralVoice';
import { CHARS_PER_SECOND, type SpeechController, type SpeechState } from '../../features/audio/speechController';
import { useSettings } from '../../features/settings/SettingsProvider';
import { fileUri } from '../../services/storage/bookFiles';
import { voiceName } from '../../services/voice/voices';
import { useTheme } from '../../theme/ThemeProvider';
import { radius, spacing } from '../../theme/tokens';
import type { Book } from '../../types/models';
import { formatDuration } from '../../features/statistics/reading';
import { IconButton } from '../common/IconButton';
import { Text } from '../common/Text';

export const RATES = [0.75, 0.9, 1, 1.1, 1.25, 1.5];
export const rateLabel = (rate: number) => `${String(rate).replace('.', ',')}×`;

interface Props {
  state: SpeechState;
  controller: SpeechController;
  book: Book;
  chapter: string | null;
  page: number;
  pageCount: number;
  onVoices: () => void;
}

export function AudioBar({ state, controller, book, chapter, page, pageCount, onVoices }: Props) {
  const { settings, updateSetting } = useSettings();
  const { colors } = useTheme();
  const playing = state.status === 'playing';
  const active = playing || state.status === 'paused';
  const toggle = () => (playing ? controller.pause() : state.status === 'paused' ? controller.resume() : controller.start(page));
  const nextRate = RATES.find((rate) => rate > settings.speechRate) ?? RATES[0];
  const at = active ? state.page : page;
  // Sonraki sayfaların uzunluğu bilinmediği için okunan sayfaların ortalaması kullanılır.
  const left = (state.charsLeft + Math.max(0, pageCount - at) * state.charsPerPage) / CHARS_PER_SECOND / settings.speechRate;
  const neural = settings.speechEngine === 'neural';

  return (
    <View style={[styles.bar, { backgroundColor: colors.card, borderColor: colors.divider }]}>
      {state.notice && (
        <Text variant="caption" tone="danger" style={styles.center}>
          {state.notice}
        </Text>
      )}
      <View style={styles.header}>
        {book.coverUri && <Image source={{ uri: fileUri(book.coverUri) }} style={styles.cover} accessibilityIgnoresInvertColors />}
        <View style={styles.flex}>
          <Text variant="caption" numberOfLines={1}>
            {book.title}
          </Text>
          <Text variant="small" tone="secondary" numberOfLines={1}>
            {[chapter, `Sayfa ${at}/${pageCount}`, `%${Math.round((at / Math.max(1, pageCount)) * 100)}`, active && left >= 60 && `yaklaşık ${formatDuration(left)} kaldı`].filter(Boolean).join(' · ')}
          </Text>
        </View>
      </View>
      <View style={styles.controls}>
        <IconButton icon="play-skip-back" label="Önceki paragraf" onPress={() => controller.skip(-1)} />
        <Jump label="−15" hint="Yaklaşık 15 saniye geri" onPress={() => controller.seek(-15)} />
        {state.status === 'loading' || state.buffering ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Ses hazırlanıyor, duraklat" onPress={() => controller.pause()} style={styles.jump}>
            <ActivityIndicator color={colors.accent} />
          </Pressable>
        ) : (
          <IconButton icon={playing ? 'pause' : 'play'} label={playing ? 'Duraklat' : 'Sesli oku'} onPress={toggle} accent />
        )}
        <Jump label="+30" hint="Yaklaşık 30 saniye ileri" onPress={() => controller.seek(30)} />
        <IconButton icon="play-skip-forward" label="Sonraki paragraf" onPress={() => controller.skip(1)} />
      </View>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Okuma hızı ${settings.speechRate}`} onPress={() => updateSetting('speechRate', nextRate)} style={styles.jump}>
          <Text variant="heading" tone="accent">
            {rateLabel(settings.speechRate)}
          </Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Ses seç" onPress={onVoices} style={styles.voice}>
          <Text variant="caption" tone="accent" numberOfLines={1}>
            {neural ? `${voiceName(settings.neuralVoice)} · yapay zekâ sesi${neuralReady(settings) ? '' : ' (bağlı değil)'}` : 'Telefonun sesi'} · Değiştir
          </Text>
        </Pressable>
        <IconButton icon="stop" label="Durdur" onPress={() => controller.stop()} />
      </View>
    </View>
  );
}

function Jump({ label, hint, onPress }: { label: string; hint: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={hint} onPress={onPress} style={styles.jump}>
      <Text variant="heading">{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  bar: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: spacing.md, paddingTop: spacing.sm, gap: 2 },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  cover: { width: 28, height: 40, borderRadius: radius.sm },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' },
  jump: { minWidth: 52, height: 44, alignItems: 'center', justifyContent: 'center' },
  voice: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' },
});
