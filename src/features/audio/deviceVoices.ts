import type { Voice } from 'expo-speech';
import { Platform } from 'react-native';

/** iOS "Premium" sesleri sıradan ses gibi bildirir; ayrım kimlikten yapılır. */
export const isNatural = (voice: Voice) => voice.quality === 'Enhanced' || /premium|enhanced/i.test(voice.identifier);
export const isTurkish = (voice: Voice) => voice.language.toLowerCase().startsWith('tr');

/** Kullanıcı ses seçmediyse, telefona indirilmiş en doğal Türkçe ses. */
export function bestTurkishVoice(voices: Voice[]): string | undefined {
  const natural = voices.filter((v) => isTurkish(v) && isNatural(v));
  return (natural.find((v) => /premium/i.test(v.identifier)) ?? natural[0])?.identifier;
}

/** iOS konuşma hızı 1'in üstünde hızla dikleşir; duyulan hız seçilenle aynı olsun diye yumuşatılır. */
export const deviceRate = (rate: number) => (Platform.OS === 'ios' && rate > 1 ? 1 + (rate - 1) / 3 : rate);
