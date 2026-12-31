import { Asset } from 'expo-asset';
import { Directory, File, Paths } from 'expo-file-system';
import { useEffect, useImperativeHandle, useRef, useState, type ComponentType, type Ref } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { WebView, type WebViewMessageEvent, type WebViewProps } from 'react-native-webview';

import type { EngineMessage, ReaderOptions } from '../../services/pdf/protocol';
import { openRange } from '../../services/storage/bookFiles';

// Paketin sınıf tipi bu TypeScript sürümünde `never`e çöküyor; özellik tipleri korunarak yeniden tanımlanır.
const Web = WebView as unknown as ComponentType<WebViewProps & { ref?: Ref<WebView> }>;

let installed: Promise<string> | null = null;

/** Paketteki motoru belge klasörüne kopyalar; uygulama başına bir kez. */
function installEngine(): Promise<string> {
  installed ??= (async () => {
    const asset = Asset.fromModule(require('../../../assets/pdfjs/engine.html'));
    await asset.downloadAsync();
    new Directory(Paths.document, 'pdfjs').create({ intermediates: true, idempotent: true });
    const target = new File(Paths.document, 'pdfjs/engine.html');
    await new File(asset.localUri!).copy(target, { overwrite: true });
    return target.uri;
  })().catch((error) => {
    installed = null;
    throw error;
  });
  return installed;
}

export interface EngineHandle {
  call(command: string, ...args: unknown[]): void;
}

export interface EngineSource {
  path: string;
  size: number;
}

interface Props {
  /** Okuyucu ve kapakta tek dosya; PDF araçlarında birden çok olabilir ve sonradan eklenebilir. */
  sources: EngineSource[];
  tool?: boolean;
  /** Verilirse okuyucu; `tool` da yoksa yalnızca kapak üretilir. */
  reader?: ReaderOptions;
  onMessage: (message: EngineMessage) => void;
  onFail: (reason: string) => void;
  ref?: Ref<EngineHandle>;
  style?: StyleProp<ViewStyle>;
}

/** PDF.js motorunu barındırır ve istediği dosya parçalarını besler. */
export function EngineView({ sources, tool, reader, onMessage, onFail, ref, style }: Props) {
  const webView = useRef<WebView>(null);
  const ranges = useRef<ReturnType<typeof openRange>[]>([]);
  const ready = useRef(false);
  const [uri, setUri] = useState<string | null>(null);

  const call = (command: string, ...args: unknown[]) =>
    webView.current?.injectJavaScript(`window.raf && window.raf.${command}(...${JSON.stringify(args)});true;`);
  useImperativeHandle(ref, () => ({ call }), []);

  useEffect(() => {
    let active = true;
    installEngine().then(
      (value) => active && setUri(value),
      () => active && onFail('PDF motoru kurulamadı'),
    );
    return () => {
      active = false;
      closeRanges();
    };
  }, []);

  const closeRanges = () => {
    for (const range of ranges.current) range.close();
    ranges.current = [];
  };
  /** Motor hazır olduktan sonra eklenen kaynaklar da açılır. */
  const openSources = () => {
    for (let i = ranges.current.length; i < sources.length; i++) {
      ranges.current.push(openRange(sources[i].path));
      if (tool) call('toolOpen', i, sources[i].size);
    }
  };
  useEffect(() => {
    if (!ready.current) return;
    try {
      openSources();
    } catch {
      onFail('Dosya açılamadı');
    }
  }, [sources]);

  const receive = (event: WebViewMessageEvent) => {
    const message = JSON.parse(event.nativeEvent.data) as EngineMessage;
    try {
      if (message.type === 'ready') {
        closeRanges();
        ready.current = true;
        openSources();
        if (reader) call('read', sources[0].size, reader);
        else if (!tool) call('cover', sources[0].size);
      } else if (message.type === 'range') {
        const { begin, end, source } = message;
        ranges.current[source]?.read(begin, Math.min(end, sources[source].size)).then(
          (data) => data !== null && call('data', begin, data, source),
          () => onFail('Dosya okunamadı'),
        );
      } else onMessage(message);
    } catch {
      onFail('Dosya açılamadı');
    }
  };

  if (!uri) return null;
  return (
    <Web
      ref={webView}
      source={{ uri }}
      style={[styles.web, style]}
      originWhitelist={['file://*', 'blob:*', 'about:*']}
      allowingReadAccessToURL={Paths.document.uri}
      allowFileAccess
      onMessage={receive}
      onError={() => onFail('PDF görüntüleyici yüklenemedi')}
      onContentProcessDidTerminate={() => onFail('Bellek yetersiz kaldı')}
      onRenderProcessGone={() => onFail('Bellek yetersiz kaldı')}
      scrollEnabled={false}
      bounces={false}
      hideKeyboardAccessoryView
      setSupportMultipleWindows={false}
    />
  );
}

const styles = StyleSheet.create({ web: { flex: 1, backgroundColor: 'transparent' } });
