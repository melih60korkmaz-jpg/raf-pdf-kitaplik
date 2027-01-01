import * as Speech from 'expo-speech';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Linking, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Button } from '../components/common/Button';
import { Card } from '../components/common/Card';
import { Chip } from '../components/common/Chip';
import { Sheet } from '../components/common/Sheet';
import { Text } from '../components/common/Text';
import { RATES, rateLabel } from '../components/reader/AudioBar';
import { APACHE_LICENSE } from '../constants/apacheLicense';
import { deviceRate, isNatural, isTurkish } from '../features/audio/deviceVoices';
import { neuralClip, neuralReady, onPhone, serverReady } from '../features/audio/neuralVoice';
import { useClips } from '../features/audio/useClipPlayer';
import { useSettings } from '../features/settings/SettingsProvider';
import { MAX_CONTENT_WIDTH, useResponsive } from '../hooks/useResponsive';
import { clearVoiceCache, voiceCacheSize } from '../services/voice/voiceCache';
import { cleanServerUrl, serverVoices } from '../services/voice/voiceServer';
import { NEURAL_VOICES } from '../services/voice/voices';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing } from '../theme/tokens';
import { formatBytes } from '../utils/format';

const SAMPLE =
  'İnsan bazen hayatında önemli kararlar vermek zorunda kalır. Ancak doğru karar vermek için yalnızca düşünmek yeterli değildir. İnsan, karşısındaki şartları anlamalı, sonuçları değerlendirmeli ve gerektiğinde sabırlı davranmalıdır.';
/** SAMPLE metninin hazır kayıtları; sunucu olmadan da dinlenir. */
const RECORDED: Record<string, number> = {
  ema: require('../../assets/voices/ema.mp3'),
  ayse: require('../../assets/voices/ayse.mp3'),
  male_2: require('../../assets/voices/male_2.mp3'),
  male_3: require('../../assets/voices/male_3.mp3'),
};

/** Ses laboratuvarı: aynı metni farklı seslerle dinleme, karşılaştırma ve kitap sesi seçimi. */
export default function VoicesScreen() {
  const { settings, updateSetting } = useSettings();
  const { colors } = useTheme();
  const { padding } = useResponsive();
  const clips = useClips();
  const [text, setText] = useState(SAMPLE);
  const [device, setDevice] = useState<Speech.Voice[] | null>(null);
  const [active, setActive] = useState<{ id: string; waiting: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const connected = serverReady(settings);
  const [license, setLicense] = useState(false);
  const own = text.trim() !== SAMPLE;

  const stop = useCallback(() => {
    request.current?.abort();
    request.current = null;
    clips.stop();
    void Speech.stop();
    setActive(null);
  }, [clips]);

  useEffect(() => {
    const look = () =>
      void Speech.getAvailableVoicesAsync().then(
        (all) => setDevice(all.filter(isTurkish).sort((a, b) => Number(isNatural(b)) - Number(isNatural(a)))),
        () => setDevice([]),
      );
    look();
    const subscription = AppState.addEventListener('change', (next) => (next === 'active' ? look() : stop()));
    return () => {
      subscription.remove();
      stop();
    };
  }, [stop]);

  const playDevice = (id: string) => {
    stop();
    if (active?.id === `device:${id}`) return;
    setError(null);
    setActive({ id: `device:${id}`, waiting: false });
    const end = () => setActive((now) => (now?.id === `device:${id}` ? null : now));
    Speech.speak(text.slice(0, 1000), { language: 'tr-TR', voice: id || undefined, rate: deviceRate(settings.speechRate), useApplicationAudioSession: false, onDone: end, onError: end });
  };

  const playNeural = async (id: string) => {
    stop();
    if (active?.id === id) return;
    setError(null);
    const abort = new AbortController();
    request.current = abort;
    setActive({ id, waiting: own });
    try {
      const clip = own ? await neuralClip(settings, id, text.trim().slice(0, 1000), abort.signal) : RECORDED[id];
      if (request.current !== abort) return;
      setActive({ id, waiting: false });
      clips.play(clip, () => setActive((now) => (now?.id === id ? null : now)));
    } catch (cause) {
      if (request.current !== abort) return;
      setActive(null);
      setError(cause instanceof Error ? cause.message : 'Ses hazırlanamadı.');
    }
  };

  const row = (id: string, name: string, detail: string, chosen: boolean, onPlay: () => void, onChoose: () => void) => {
    const now = active?.id === id;
    return (
      <View key={id} style={[styles.voice, { borderColor: colors.divider }]}>
        <View style={styles.flex}>
          <Text>{name}</Text>
          <Text variant="small" tone="secondary">
            {detail}
          </Text>
        </View>
        {now && active.waiting ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`${name}: vazgeç`} onPress={stop} style={styles.wait}>
            <ActivityIndicator color={colors.accent} />
          </Pressable>
        ) : (
          <Chip label={now ? 'Durdur' : 'Dinle'} selected={now} onPress={onPlay} />
        )}
        <Pressable
          accessibilityRole="radio"
          accessibilityLabel={`Kitapları ${name} okusun`}
          accessibilityState={{ checked: chosen }}
          onPress={onChoose}
          style={styles.wait}>
          <View style={[styles.radio, { borderColor: chosen ? colors.accent : colors.textSecondary }]}>
            {chosen && <View style={[styles.dot, { backgroundColor: colors.accent }]} />}
          </View>
        </Pressable>
      </View>
    );
  };

  const neural = settings.speechEngine === 'neural';
  const chooseDevice = (id: string) => {
    updateSetting('speechEngine', 'device');
    updateSetting('speechVoice', id);
  };
  const chooseNeural = (id: string) => {
    if (!neuralReady(settings, id)) return setError('Bu sesle kitap okumak için önce aşağıdan ses sunucusuna bağlan. Örnekleri bağlanmadan da dinleyebilirsin.');
    setError(null);
    updateSetting('neuralVoice', id);
    updateSetting('speechEngine', 'neural');
  };

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding }}>
      <View style={styles.content}>
        <Text variant="caption" tone="secondary">
          Sesleri aynı metinle dinle, beğendiğini sağındaki yuvarlaktan seç. Kitaplarını o okur.
        </Text>
        <Card style={styles.block}>
          <Text variant="heading">Deneme metni</Text>
          <TextInput
            accessibilityLabel="Deneme metni"
            multiline
            maxLength={1000}
            value={text}
            onChangeText={(value) => {
              stop();
              setText(value);
            }}
            style={[styles.input, { color: colors.text, borderColor: colors.divider }]}
          />
          {own && <Button label="Örnek metne dön" variant="secondary" onPress={() => { stop(); setText(SAMPLE); }} />}
          <View style={styles.row}>
            {RATES.map((rate) => (
              <Chip key={rate} label={rateLabel(rate)} selected={settings.speechRate === rate} onPress={() => updateSetting('speechRate', rate)} />
            ))}
          </View>
        </Card>
        {error && (
          <Text variant="caption" tone="danger" accessibilityLiveRegion="polite">
            {error}
          </Text>
        )}
        <Card style={styles.block}>
          <Text variant="heading">Yapay zekâ sesleri</Text>
          <Text variant="small" tone="secondary">
            {own && !connected
              ? onPhone('ema')
                ? 'Ema telefonda okur, internet gerekmez. Diğer sesler ses sunucusu ister.'
                : 'Kendi metnini bu seslerle dinlemek için ses sunucusuna bağlan.'
              : own
                ? 'Metnini bu sesler okur.'
                : 'Örnek metnin hazır kayıtları çalınır; internet gerekmez.'}
          </Text>
          {NEURAL_VOICES.map((v) => row(v.id, v.name, onPhone(v.id) ? `${v.detail} · telefonda çalışır, internetsiz` : v.detail, neural && settings.neuralVoice === v.id, () => void playNeural(v.id), () => chooseNeural(v.id)))}
        </Card>
        <Card style={styles.block}>
          <Text variant="heading">Telefonun sesleri</Text>
          <Text variant="small" tone="secondary">
            İnternetsiz çalışır, metin telefondan çıkmaz.
          </Text>
          {row('device:', 'Otomatik', 'Telefondaki en doğal Türkçe ses', !neural && !settings.speechVoice, () => playDevice(''), () => chooseDevice(''))}
          {device?.map((v) => row(`device:${v.identifier}`, v.name, isNatural(v) ? 'Gelişmiş' : 'Standart', !neural && settings.speechVoice === v.identifier, () => playDevice(v.identifier), () => chooseDevice(v.identifier)))}
          {device && !device.some(isNatural) && (
            <Text variant="small" tone="secondary">
              Daha doğal bir ses için iPhone’da Ayarlar › Erişilebilirlik › Seslendirilen İçerik › Sesler › Türkçe bölümünden
              “Gelişmiş” veya “Premium” bir ses indir.
            </Text>
          )}
        </Card>
        <ServerCard />
        <CacheCard />
        <Card style={styles.block}>
          <Text variant="heading">Ses kaynakları</Text>
          <Text variant="small" tone="secondary">
            Bu sesler yapay zekâ ile üretilir, gerçek kişilere ait değildir. Hazır kayıtlar MP3’e çevrildi ve ses düzeyleri eşitlendi; Ema’nın modeli telefonda çalışacak biçime çevrildi.
          </Text>
          {NEURAL_VOICES.map((v) => (
            <Pressable key={v.id} accessibilityRole="link" onPress={() => void Linking.openURL(v.url)} style={styles.link}>
              <Text variant="caption" tone="accent">
                {v.name}: {v.credit}
              </Text>
            </Pressable>
          ))}
          <Pressable accessibilityRole="button" onPress={() => setLicense(true)} style={styles.link}>
            <Text variant="caption" tone="accent">
              Ema’nın lisans metni (Apache 2.0)
            </Text>
          </Pressable>
        </Card>
      </View>
      {license && (
        <Sheet title="Apache 2.0" onClose={() => setLicense(false)}>
          <ScrollView>
            <Text variant="small">{APACHE_LICENSE}</Text>
          </ScrollView>
        </Sheet>
      )}
    </ScrollView>
  );
}

function ServerCard() {
  const { settings, updateSetting } = useSettings();
  const { colors } = useTheme();
  const [url, setUrl] = useState(settings.voiceServer);
  const [code, setCode] = useState(settings.voiceCode);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const connected = serverReady(settings);

  const connect = async () => {
    const address = cleanServerUrl(url);
    if (!address) return setNote({ text: 'Adres https:// ile başlamalı.', bad: true });
    if (!code.trim()) return setNote({ text: 'Erişim kodunu yaz.', bad: true });
    setBusy(true);
    setNote(null);
    try {
      const count = (await serverVoices({ url: address, code: code.trim() })).length;
      updateSetting('voiceServer', address);
      updateSetting('voiceCode', code.trim());
      setNote({ text: `Bağlandı. ${count} ses hazır.`, bad: false });
    } catch (cause) {
      setNote({ text: cause instanceof Error ? cause.message : 'Bağlanılamadı.', bad: true });
    } finally {
      setBusy(false);
    }
  };
  const disconnect = () => {
    updateSetting('voiceServer', '');
    updateSetting('voiceCode', '');
    if (!onPhone(settings.neuralVoice)) updateSetting('speechEngine', 'device');
    setCode('');
    setNote({ text: 'Bağlantı kaldırıldı.', bad: false });
  };
  const input = [styles.field, { color: colors.text, borderColor: colors.divider }];

  return (
    <Card style={styles.block}>
      <Text variant="heading">Ses sunucusu{connected ? ' · bağlı' : ''}</Text>
      <Text variant="small" tone="secondary">
        {onPhone('ema') ? 'Ema için gerekmez. Diğer yapay zekâ sesleri okurken' : 'Kitabı yapay zekâ sesi okurken'} yalnızca okunan cümleler bu sunucuya gider. PDF dosyan ve kitap adı gönderilmez; sunucu metni saklamaz.
      </Text>
      <TextInput accessibilityLabel="Sunucu adresi" placeholder="https://…" placeholderTextColor={colors.textSecondary} autoCapitalize="none" autoCorrect={false} keyboardType="url" value={url} onChangeText={setUrl} style={input} />
      <TextInput accessibilityLabel="Erişim kodu" placeholder="Erişim kodu" placeholderTextColor={colors.textSecondary} autoCapitalize="none" autoCorrect={false} secureTextEntry value={code} onChangeText={setCode} style={input} />
      <Button label={busy ? 'Bağlanıyor…' : 'Bağlan'} icon="cloud-outline" disabled={busy} onPress={() => void connect()} />
      {connected && <Button label="Bağlantıyı kaldır" variant="secondary" disabled={busy} onPress={disconnect} />}
      {note && (
        <Text variant="caption" tone={note.bad ? 'danger' : 'secondary'} accessibilityLiveRegion="polite">
          {note.text}
        </Text>
      )}
    </Card>
  );
}

function CacheCard() {
  const [size, setSize] = useState(voiceCacheSize);
  if (size === 0) return null;
  return (
    <Card style={styles.block}>
      <Text variant="heading">İndirilen sesler</Text>
      <Text variant="small" tone="secondary">
        Dinlediğin cümleler {formatBytes(size)} yer tutuyor; aynı yeri yeniden dinlerken internet gerekmez. 200 MB’ı aşınca en eskiler kendiliğinden silinir.
      </Text>
      <Button label="İndirilen sesleri sil" icon="trash-outline" variant="secondary" onPress={() => { clearVoiceCache(); setSize(0); }} />
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', gap: spacing.lg },
  block: { gap: spacing.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  input: { minHeight: 120, borderWidth: 1, borderRadius: radius.md, padding: spacing.md, fontSize: 16, lineHeight: 23, textAlignVertical: 'top' },
  field: { minHeight: 48, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: spacing.md, fontSize: 16 },
  voice: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 60, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.sm },
  wait: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5 },
  link: { minHeight: 44, justifyContent: 'center' },
});
