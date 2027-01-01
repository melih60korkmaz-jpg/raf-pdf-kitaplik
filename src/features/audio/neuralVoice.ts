import { cachedVoice, storeVoice } from '../../services/voice/voiceCache';
import { synthesize, voiceKey, VoiceError } from '../../services/voice/voiceServer';
import type { Settings } from '../../types/models';
import { phoneEma, speakOnPhone } from './ema/phoneEma';

/** Ses telefonda mı üretiliyor? */
export const onPhone = (voice: string) => voice === 'ema' && phoneEma;
export const serverReady = (settings: Settings) => !!settings.voiceServer && !!settings.voiceCode;
export const neuralReady = (settings: Settings, voice = settings.neuralVoice) => onPhone(voice) || serverReady(settings);

/** Cümlenin ses dosyası; Ema telefonda, diğer sesler sunucuda üretilir. Hazırlanmış cümle yeniden üretilmez. */
export async function neuralClip(settings: Settings, voice: string, text: string, signal: AbortSignal): Promise<string> {
  const phone = onPhone(voice);
  const name = `${voiceKey(phone ? 'ema-telefon' : voice, text)}.${phone ? 'wav' : 'mp3'}`;
  const cached = cachedVoice(name);
  if (cached) return cached;
  if (phone) return storeVoice(name, await speakOnPhone(text, signal));
  if (!serverReady(settings)) throw new VoiceError('Bu ses için önce ses sunucusuna bağlan.');
  return storeVoice(name, await synthesize({ url: settings.voiceServer, code: settings.voiceCode }, text, voice, signal));
}
