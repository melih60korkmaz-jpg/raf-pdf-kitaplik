export interface NeuralVoice {
  id: string;
  name: string;
  detail: string;
  /** Kaynak model ve lisansı; CC lisansları uygulamada atıf ister. */
  credit: string;
  url: string;
}

/** Dinlenerek seçilen yapay zekâ sesleri. Kimlikler sunucudakilerle aynıdır. */
export const NEURAL_VOICES: NeuralVoice[] = [
  { id: 'ema', name: 'Ema', detail: 'Kadın', credit: 'EMA Lightning · Apache 2.0', url: 'https://huggingface.co/canberkkkkkk/ema-lightning' },
  { id: 'ayse', name: 'Ayşe', detail: 'Kadın, olgun', credit: 'Seslen TTS · CC BY-SA 4.0', url: 'https://huggingface.co/seslen-tr/seslen-tts' },
  { id: 'male_2', name: 'Mert', detail: 'Erkek, enerjik (Pocket Erkek 2)', credit: 'Pocket TTS Turkish · CC BY 4.0', url: 'https://huggingface.co/wite-tech/pocket-tts-turkish' },
  { id: 'male_3', name: 'Kerem', detail: 'Erkek, net (Pocket Erkek 3)', credit: 'Pocket TTS Turkish · CC BY 4.0', url: 'https://huggingface.co/wite-tech/pocket-tts-turkish' },
];

export const voiceName = (id: string) => NEURAL_VOICES.find((v) => v.id === id)?.name ?? 'Ema';
