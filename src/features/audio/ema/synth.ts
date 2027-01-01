import { pieces, spokenTurkish } from './spoken.ts';

/** Ema Lightning'in telefondaki karşılığı. Üç ONNX modeli sırayla çalışır: metin → süre → ses. */
export const RATE = 48_000;
const LATENT = 64;
const STEPS = 4;
const MAX_WORD_FRAMES = 250;
const VOCAB = ['', '', ...' !"%&\'(),-./:;?abcdefghijklmnopqrstuvwxyzçöüğış'];
const LETTER = new Map(VOCAB.map((c, i) => [c, i]));

type Data = Float32Array | Int32Array | Int16Array;
export interface EmaTensor {
  data: unknown;
}
export interface EmaSession {
  run(feeds: Record<string, unknown>): Promise<Record<string, EmaTensor>>;
}
export interface EmaRuntime {
  text: EmaSession;
  sound: EmaSession;
  decoder: EmaSession;
  tensor(type: 'float32' | 'int32', data: Data, dims: number[]): unknown;
}

/** Sabit tohumlu gürültü: aynı cümle hep aynı tonda okunur. */
function noise(length: number, seed: number): Float32Array {
  const out = new Float32Array(length);
  let state = seed >>> 0;
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = 0; i < length; i += 2) {
    const r = Math.sqrt(-2 * Math.log(1 - random()));
    const a = 2 * Math.PI * random();
    out[i] = r * Math.cos(a);
    if (i + 1 < length) out[i + 1] = r * Math.sin(a);
  }
  return out;
}

/** Her harfin sözcüğü; aradaki boşluk önceki sözcüğe aittir. */
function wordsOf(text: string): number[] {
  let word = -1;
  return [...text].map((c, i) => {
    if (c !== ' ' && (i === 0 || text[i - 1] === ' ')) word++;
    return Math.max(0, word);
  });
}

async function speakPiece({ text: textModel, sound, decoder, tensor }: EmaRuntime, text: string, seed: number): Promise<Int16Array> {
  const L = text.length;
  const words = wordsOf(text);
  const ids = Int32Array.from([...text], (c) => LETTER.get(c) ?? 1);
  const encoded = await textModel.run({ ids: tensor('int32', ids, [1, L]) });
  const durations = encoded.dur.data as Float32Array;

  // Harf süreleri sözcüklere toplanır; her sözcük tam sayıda kare alır.
  const count = words[L - 1] + 1;
  const spoken = new Array<number>(count).fill(0);
  const total = new Array<number>(count).fill(0);
  words.forEach((w, i) => {
    spoken[w] += durations[i];
    total[w] += Math.max(durations[i], 1e-4);
  });
  const centers = new Float32Array(L);
  const passed = new Array<number>(count).fill(0);
  words.forEach((w, i) => {
    const d = Math.max(durations[i], 1e-4);
    centers[i] = Math.min(1, Math.max(0, (passed[w] + d / 2) / total[w]));
    passed[w] += d;
  });
  const frames = spoken.map((d) => Math.min(MAX_WORD_FRAMES, Math.max(1, Math.round(d))));
  const T = frames.reduce((a, b) => a + b, 0);
  const frameWord = new Int32Array(T);
  const framePosition = new Float32Array(T);
  let at = 0;
  frames.forEach((n, w) => {
    for (let k = 0; k < n; k++, at++) {
      frameWord[at] = w;
      framePosition[at] = k / n;
    }
  });

  const { z } = await sound.run({
    h: encoded.h,
    cw: tensor('int32', Int32Array.from(words), [1, L]),
    cp: tensor('float32', centers, [1, L]),
    fw: tensor('int32', frameWord, [1, T]),
    fp: tensor('float32', framePosition, [1, T]),
    noise: tensor('float32', noise(STEPS * T * LATENT, seed), [1, STEPS, T, LATENT]),
  });
  return (await decoder.run({ z })).audio.data as Int16Array;
}

export function wav(parts: Int16Array[]): Uint8Array {
  const samples = parts.reduce((sum, p) => sum + p.length, 0);
  const bytes = new Uint8Array(44 + samples * 2);
  const view = new DataView(bytes.buffer);
  const word = (at: number, text: string) => [...text].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  word(0, 'RIFF');
  view.setUint32(4, 36 + samples * 2, true);
  word(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  word(36, 'data');
  view.setUint32(40, samples * 2, true);
  let at = 44;
  for (const part of parts) {
    bytes.set(new Uint8Array(part.buffer, part.byteOffset, part.byteLength), at);
    at += part.byteLength;
  }
  return bytes;
}

/** Metnin WAV dosyası. Vazgeçilirse sıradaki parçaya geçmeden durur. */
export async function emaSpeech(runtime: EmaRuntime, text: string, signal: AbortSignal): Promise<Uint8Array> {
  const parts: Int16Array[] = [];
  for (const [i, piece] of pieces(spokenTurkish(text)).entries()) {
    if (signal.aborted) throw new Error('İptal edildi.');
    parts.push(await speakPiece(runtime, piece.text, 7_000_021 + i));
    if (piece.pause) parts.push(new Int16Array(Math.round(piece.pause * RATE)));
  }
  if (!parts.length) parts.push(new Int16Array(RATE / 10));
  return wav(parts);
}
