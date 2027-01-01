import { Asset } from 'expo-asset';
import { NativeModules, Platform } from 'react-native';

import { emaSpeech, type EmaRuntime } from './synth';

/** Çalıştırıcı yalnızca onu içeren uygulama sürümünde vardır; Expo Go'da ve eski sürümde Ema telefonda çalışmaz. */
export const phoneEma = Platform.OS !== 'web' && !!NativeModules.Onnxruntime;

let runtime: Promise<EmaRuntime> | null = null;

async function load(): Promise<EmaRuntime> {
  // Eski sürümde bulunmayan yerel parça, kontrol edilmeden yüklenmez.
  const { InferenceSession, Tensor } = require('onnxruntime-react-native') as typeof import('onnxruntime-react-native');
  const open = async (model: number) => {
    const asset = await Asset.fromModule(model).downloadAsync();
    const path = decodeURIComponent((asset.localUri ?? asset.uri).replace(/^file:\/\//, ''));
    // İki çekirdek yeter; fazlası telefonu ısıtır.
    return InferenceSession.create(path, { intraOpNumThreads: 2, interOpNumThreads: 1 });
  };
  const text = await open(require('../../../../assets/ema/ema-text.onnx'));
  const sound = await open(require('../../../../assets/ema/ema-sound.onnx'));
  const decoder = await open(require('../../../../assets/ema/ema-decoder.onnx'));
  return { text, sound, decoder, tensor: (type, data, dims) => new Tensor(type as 'float32', data as Float32Array, dims) } as EmaRuntime;
}

let queue: Promise<unknown> = Promise.resolve();

/** Cümleler sırayla üretilir; sırası gelmeden vazgeçilen hiç üretilmez. */
export function speakOnPhone(text: string, signal: AbortSignal): Promise<Uint8Array> {
  const job = queue.then(async () => {
    if (signal.aborted) throw new Error('İptal edildi.');
    try {
      runtime ??= load();
      return await emaSpeech(await runtime, text, signal);
    } catch (error) {
      if (signal.aborted) throw error;
      // Model yüklenemediyse sonraki deneme baştan yüklesin.
      runtime = null;
      console.warn('Ema', error);
      throw new Error('Ema bu cümleyi okuyamadı. Yeniden dene veya telefonun sesini seç.');
    }
  });
  queue = job.catch(() => {});
  return job;
}
