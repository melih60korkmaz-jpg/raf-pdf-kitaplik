/** Ses sunucusu istemcisi. Sunucuya yalnızca okunacak cümle gider; kitap adı veya dosya gitmez. */
export interface VoiceServer {
  url: string;
  code: string;
}

export class VoiceError extends Error {
  readonly retry: boolean;
  constructor(message: string, retry = false) {
    super(message);
    this.retry = retry;
  }
}

const LOCAL = /^http:\/\/(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;

/** Adresi düzeltir; şifresiz bağlantıya yalnızca ev ağında izin verilir. */
export function cleanServerUrl(input: string): string | null {
  const url = input.trim().replace(/\/+$/, '');
  return /^https:\/\/[^\s/]+\.[^\s/]+/.test(url) || LOCAL.test(url) ? url : null;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function request(server: VoiceServer, path: string, signal?: AbortSignal, body?: unknown): Promise<Response> {
  const abort = new AbortController();
  const cancel = () => abort.abort();
  if (signal?.aborted) cancel();
  signal?.addEventListener('abort', cancel);
  const timer = setTimeout(cancel, 45_000);
  let response: Response;
  try {
    response = await fetch(server.url + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization: `Bearer ${server.code}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: abort.signal,
    });
  } catch {
    if (signal?.aborted) throw new VoiceError('İptal edildi.');
    throw new VoiceError('Ses sunucusuna ulaşılamadı. İnternet bağlantını kontrol et.', true);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
  if (response.ok) return response;
  if (response.status === 401) throw new VoiceError('Erişim kodu geçersiz.');
  if (response.status === 402) throw new VoiceError('Bugünkü yapay zekâ sesi sınırı doldu. Telefonun sesiyle devam edebilirsin.');
  if (response.status === 429) throw new VoiceError('Ses sunucusu yoğun.', true);
  throw new VoiceError('Ses sunucusu yanıt veremedi.', response.status >= 500);
}

/** Sunucunun sunduğu seslerin kimlikleri. */
export async function serverVoices(server: VoiceServer): Promise<string[]> {
  const list: unknown = await (await request(server, '/tts/voices')).json().catch(() => null);
  if (!Array.isArray(list)) throw new VoiceError('Bu adreste Okuraf ses sunucusu yok.');
  return list.map((v: { id: string }) => v.id);
}

interface Job {
  id: string;
  status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
}

async function produce(server: VoiceServer, text: string, voice: string, signal: AbortSignal): Promise<Uint8Array> {
  let job = (await (await request(server, '/tts/generate', signal, { text, voice, wait: 25 })).json()) as Job;
  try {
    for (let i = 0; i < 90 && (job.status === 'queued' || job.status === 'running'); i++) {
      await wait(1000);
      job = (await (await request(server, `/tts/jobs/${job.id}`, signal)).json()) as Job;
    }
    if (job.status !== 'done') throw new VoiceError('Bu cümle seslendirilemedi.', true);
    return new Uint8Array(await (await request(server, `/tts/jobs/${job.id}/audio`, signal)).arrayBuffer());
  } catch (error) {
    if (job.status === 'queued' || job.status === 'running') request(server, `/tts/cancel/${job.id}`, undefined, {}).catch(() => {});
    throw error;
  }
}

/** Metni MP3'e çevirir; geçici hatalarda iki kez daha dener. */
export async function synthesize(server: VoiceServer, text: string, voice: string, signal: AbortSignal, pause = 1200): Promise<Uint8Array> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await produce(server, text, voice, signal);
    } catch (error) {
      if (signal.aborted || attempt >= 3 || !(error instanceof VoiceError && error.retry)) throw error;
      await wait(pause * attempt);
    }
  }
}

/** Önbellek adı: aynı ses ve metin aynı dosyayı bulur. */
export function voiceKey(voice: string, text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `${voice}-${(b >>> 0).toString(36)}${(a >>> 0).toString(36)}-${text.length}`;
}
