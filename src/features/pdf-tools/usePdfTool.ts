import { useCallback, useEffect, useRef, useState } from 'react';

import type { OutputPage, ToolMessage } from '../../services/pdf/protocol';
import { createOutputFile, type OutputFile } from '../../services/storage/outputFile';
import type { EngineHandle } from '../pdf-reader/EngineView';

export interface Thumb {
  image: string;
  ratio: number;
}

interface Job {
  file: OutputFile;
  size: number;
  /** Kaynaktan okunması beklenen bayt. */
  expected: number;
  onProgress: (value: number) => void;
  resolve: (file: OutputFile) => void;
  reject: (error: Error) => void;
}

const ERRORS = {
  password: 'Parola korumalı PDF düzenlenemez.',
  open: 'Dosya açılamadı; bozuk olabilir.',
  build: 'Yeni PDF oluşturulamadı. Dosya bozuk olabilir ya da bellek yetmemiştir.',
};

export class ToolCancelled extends Error {}

/** Görünmeyen PDF motoruyla konuşur: sayfa sayısı, küçük resimler ve yeni PDF üretimi. */
export function usePdfTool() {
  const engine = useRef<EngineHandle>(null);
  const job = useRef<Job | null>(null);
  /** Artınca motor sıfırdan kurulur; süren işi durdurmanın tek yolu budur. */
  const [generation, setGeneration] = useState(0);
  const [pageCounts, setPageCounts] = useState<Record<number, number>>({});
  const [thumbs, setThumbs] = useState<Record<string, Thumb>>({});
  const [error, setError] = useState<{ source: number; message: string } | null>(null);

  const stop = useCallback((reason: Error) => {
    const current = job.current;
    if (!current) return;
    job.current = null;
    current.file.remove();
    current.reject(reason);
  }, []);
  useEffect(() => () => stop(new ToolCancelled()), [stop]);

  const receive = (message: { type: string }) => {
    const m = message as ToolMessage;
    const current = job.current;
    switch (m.type) {
      case 'tool-opened':
        return setPageCounts((counts) => ({ ...counts, [m.source]: m.pageCount }));
      case 'tool-thumb':
        return setThumbs((all) => ({ ...all, [`${m.source}:${m.page}`]: m }));
      case 'tool-error':
        if (m.source < 0) return stop(new Error(ERRORS[m.message]));
        return setError({ source: m.source, message: ERRORS[m.message] });
      case 'tool-progress':
        return current?.onProgress(Math.min(m.loaded / current.expected, 1) * 0.5);
      case 'tool-output':
        if (current) current.size = m.size;
        return engine.current?.call('toolRead', 0);
      case 'tool-chunk':
        if (!current) return;
        current.file.write(m.data).then(
          () => {
            if (job.current !== current) return;
            current.onProgress(0.5 + (0.5 * m.end) / current.size);
            if (m.end < current.size) return engine.current?.call('toolRead', m.end);
            current.file.close();
            job.current = null;
            current.resolve(current.file);
          },
          () => stop(new Error('Çıktı yazılamadı. Cihazda boş yer kalmamış olabilir.')),
        );
    }
  };

  const fail = (reason: string) => {
    if (job.current) {
      stop(new Error(reason));
      setGeneration((n) => n + 1);
    } else setError({ source: 0, message: reason });
  };

  /** Sonuç dosyasını kullanan taraf `remove` ile siler. */
  const build = (pages: OutputPage[], expected: number, onProgress: (value: number) => void) =>
    new Promise<OutputFile>((resolve, reject) => {
      job.current = { file: createOutputFile(), size: 0, expected: Math.max(expected, 1), onProgress, resolve, reject };
      engine.current?.call('toolBuild', pages.map(({ source, page, rotate }) => ({ source, page, rotate })));
    });

  const cancel = () => {
    if (!job.current) return;
    stop(new ToolCancelled());
    setGeneration((n) => n + 1);
  };

  return {
    engine, generation, pageCounts, thumbs, error, receive, fail, build, cancel,
    requestThumbs: useCallback((pages: [number, number][]) => engine.current?.call('toolThumbs', pages), []),
  };
}
