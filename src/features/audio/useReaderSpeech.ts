import * as Speech from 'expo-speech';
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { useSettings } from '../settings/SettingsProvider';
import { SpeechController, type SpeechState } from './speechController';

/** Kullanıcı ses seçmediyse, telefona indirilmiş gelişmiş Türkçe ses varsa o kullanılır. */
export function bestTurkishVoice(voices: Speech.Voice[]): string | undefined {
  return voices.find((v) => v.language.toLowerCase().startsWith('tr') && v.quality === 'Enhanced')?.identifier;
}

interface Options {
  requestPage: (page: number) => void;
  pageCount: number;
  onSentence: (page: number | null, sentence: string) => void;
}

export function useReaderSpeech(options: Options) {
  const { settings } = useSettings();
  const latest = useRef({ options, settings });
  latest.current = { options, settings };
  const [state, setState] = useState<SpeechState>({ status: 'idle', page: 1, index: 0, total: 0, notice: null });

  const automatic = useRef<string | undefined>(undefined);
  useEffect(() => {
    const look = () =>
      void Speech.getAvailableVoicesAsync().then(
        (voices) => (automatic.current = bestTurkishVoice(voices)),
        () => {},
      );
    look();
    // Ses, Ayarlar'dan indirilip uygulamaya dönülünce de fark edilsin.
    const subscription = AppState.addEventListener('change', (next) => next === 'active' && look());
    return () => subscription.remove();
  }, []);

  const [controller] = useState(
    () =>
      new SpeechController(
        {
          speak: (text, { onDone, onError }) =>
            Speech.speak(text, {
              language: 'tr-TR',
              voice: latest.current.settings.speechVoice || automatic.current,
              rate: latest.current.settings.speechRate,
              useApplicationAudioSession: false,
              onDone,
              onError,
            }),
          stop: () => void Speech.stop(),
        },
        (page) => latest.current.options.requestPage(page),
        () => latest.current.options.pageCount,
        (next, sentence) => {
          setState(next);
          latest.current.options.onSentence(sentence === null ? null : next.page, sentence ?? '');
        },
      ),
  );

  useEffect(() => {
    // Ekran kilitlenince veya uygulamadan çıkınca yarım cümleden devam edilebilsin.
    const subscription = AppState.addEventListener('change', (next) => next !== 'active' && controller.pause());
    return () => {
      subscription.remove();
      controller.stop();
    };
  }, [controller]);

  useEffect(() => controller.restartSentence(), [controller, settings.speechRate, settings.speechVoice]);

  return { state, controller };
}
