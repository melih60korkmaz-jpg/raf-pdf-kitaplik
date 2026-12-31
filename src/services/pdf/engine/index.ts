// WebView giriş noktası; scripts/build-pdf-engine.mjs bunu assets/pdfjs/engine.html'e paketler.
import { cover } from './cover.ts';
import { post, receiveData } from './document.ts';
import { readerCommands } from './reader.ts';
import { toolBuild, toolOpen, toolRead, toolThumbs } from './tools.ts';

window.raf = { cover, data: receiveData, toolOpen, toolThumbs, toolBuild, toolRead, ...readerCommands };
post({ type: 'ready' });
