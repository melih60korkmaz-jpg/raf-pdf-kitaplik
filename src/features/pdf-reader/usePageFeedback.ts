import { setAudioModeAsync, useAudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef } from 'react';

import { useSettings } from '../settings/SettingsProvider';

// Gerçek kitap kayıtları (CC0, OpenGameArt). Art arda aynı kayıt çalmaz.
const SOUNDS = [
  require('../../../assets/sounds/page-turn-1.wav'),
  require('../../../assets/sounds/page-turn-2.wav'),
  require('../../../assets/sounds/page-turn-3.wav'),
  require('../../../assets/sounds/page-turn-4.wav'),
  require('../../../assets/sounds/page-turn-5.wav'),
];

/** Sayfa çevrilince hışırtı ve hafif titreşim; ikisi de ayarlardan kapatılabilir. */
export function usePageFeedback() {
  const { settings } = useSettings();
  // SOUNDS sabit uzunlukta olduğu için kanca sırası değişmez.
  const players = SOUNDS.map((sound) => useAudioPlayer(sound));
  const last = useRef(0);

  useEffect(() => {
    // Varsayılan olarak sessiz moda uyulur; kullanıcının dinlediği müzik hiçbir durumda kesilmez.
    setAudioModeAsync({ playsInSilentMode: settings.soundInSilent, interruptionMode: 'mixWithOthers' }).catch(() => {});
  }, [settings.soundInSilent]);

  return (silent: boolean) => {
    if (settings.pageSound && !silent) {
      last.current = (last.current + 1 + Math.floor(Math.random() * (players.length - 1))) % players.length;
      const player = players[last.current];
      player.volume = 0.65 + Math.random() * 0.2;
      player
        .seekTo(0)
        .then(() => player.play())
        .catch(() => {});
    }
    if (settings.pageHaptic) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };
}
