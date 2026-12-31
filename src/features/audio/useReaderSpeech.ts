import * as Speech from 'expo-speech';
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { useSettings } from '../settings/SettingsProvider';
import { bestTurkishVoice, deviceRate } from './deviceVoices';
import { NeuralSpeaker } from './neuralSpeaker';
import { neuralClip } from './neuralVoice';
import { IDLE, SpeechController, type SpeechState } from './speechController';
import { useClips } from './useClipPlayer';

interface Options {
  requestPage: (page: number) => void;
  pageCount: number;
  onSentence: (page: number | null, sentence: string) => void;
}

export function useReaderSpeech(options: Options) {
  const { settings } = useSettings();
  const latest = useRef({ options, settings });
  latest.current = { options, settings };
  const [state, setState] = useState<SpeechState>(IDLE);
  const clips = useClips();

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

  const [neural] = useState(
    () => new NeuralSpeaker((text, signal) => neuralClip(latest.current.settings, latest.current.settings.neuralVoice, text, signal), clips),
  );
  const [controller] = useState(
    () =>
      new SpeechController(
        {
          speak: (text, callbacks) => {
            const { speechEngine, speechVoice, speechRate } = latest.current.settings;
            if (speechEngine === 'neural') return neural.speak(text, callbacks);
            Speech.speak(text, {
              language: 'tr-TR',
              voice: speechVoice || automatic.current,
              rate: deviceRate(speechRate),
              useApplicationAudioSession: false,
              onDone: callbacks.onDone,
              onError: () => callbacks.onError(),
            });
          },
          prepare: (texts) => latest.current.settings.speechEngine === 'neural' && neural.prepare(texts),
          stop: () => {
            neural.stop();
            void Speech.stop();
          },
        },
        (page) => latest.current.options.requestPage(page),
        () => latest.current.options.pageCount,
        (next, sentence) => {
          setState(next);
          if (next.status === 'idle') {
            neural.release();
            clips.release();
          }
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

  // Yapay zekâ sesinin hızı çalarken değişir; telefonun sesi cümleyi yeni hızla baştan okur.
  const deviceSpeed = settings.speechEngine === 'device' ? settings.speechRate : 0;
  useEffect(() => {
    // Eski sesle hazırlanan cümleler bırakılır.
    neural.release();
    controller.restartSentence();
  }, [controller, neural, deviceSpeed, settings.speechVoice, settings.speechEngine, settings.neuralVoice]);

  return { state, controller };
}
