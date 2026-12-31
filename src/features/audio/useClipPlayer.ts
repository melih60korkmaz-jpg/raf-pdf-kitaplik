import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { useEffect, useState } from 'react';

import { useSettings } from '../settings/SettingsProvider';
import type { ClipPlayer } from './neuralSpeaker';

type Clip = string | number;

/** Tek ses çalar: yeni ses öncekini susturur. */
export class Clips implements ClipPlayer {
  private player: AudioPlayer | null = null;
  private onEnd: (() => void) | null = null;
  private rate = 1;
  silentMode = false;

  play(clip: Clip, onEnd: () => void) {
    const source = typeof clip === 'string' ? { uri: clip } : clip;
    if (!this.player) {
      // Kitap dinlerken sessiz anahtarı sesi kapatmasın, başka uygulamanın müziği üste binmesin.
      void setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'doNotMix' }).catch(() => {});
      this.player = createAudioPlayer(source);
      this.player.addListener('playbackStatusUpdate', (status) => {
        if (!status.didJustFinish) return;
        const end = this.onEnd;
        this.onEnd = null;
        end?.();
      });
    } else this.player.replace(source);
    this.onEnd = onEnd;
    this.setRate(this.rate);
    this.player.play();
  }

  setRate(rate: number) {
    this.rate = rate;
    if (!this.player) return;
    this.player.shouldCorrectPitch = true;
    this.player.setPlaybackRate(rate, 'high');
  }

  stop() {
    this.onEnd = null;
    this.player?.pause();
  }

  /** Dinleme bitti; sayfa sesinin ayarı geri gelir. */
  release() {
    this.stop();
    if (!this.player) return;
    this.player.remove();
    this.player = null;
    void setAudioModeAsync({ playsInSilentMode: this.silentMode, interruptionMode: 'mixWithOthers' }).catch(() => {});
  }
}

export function useClips(): Clips {
  const { settings } = useSettings();
  const [clips] = useState(() => new Clips());
  clips.silentMode = settings.soundInSilent;
  useEffect(() => () => clips.release(), [clips]);
  useEffect(() => clips.setRate(settings.speechRate), [clips, settings.speechRate]);
  return clips;
}
