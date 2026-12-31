import { cachedVoice, storeVoice } from '../../services/voice/voiceCache';
import { synthesize, voiceKey, VoiceError } from '../../services/voice/voiceServer';
import type { Settings } from '../../types/models';

export const neuralReady = (settings: Settings) => !!settings.voiceServer && !!settings.voiceCode;

/** Cümlenin ses dosyası; daha önce hazırlandıysa internete çıkılmaz. */
export async function neuralClip(settings: Settings, voice: string, text: string, signal: AbortSignal): Promise<string> {
  const key = voiceKey(voice, text);
  const cached = cachedVoice(key);
  if (cached) return cached;
  if (!neuralReady(settings)) throw new VoiceError('Yapay zekâ sesi için önce ses sunucusuna bağlan.');
  return storeVoice(key, await synthesize({ url: settings.voiceServer, code: settings.voiceCode }, text, voice, signal));
}
