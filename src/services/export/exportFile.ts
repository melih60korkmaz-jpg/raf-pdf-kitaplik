import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';

import type { ExportBook, ExportKind } from './exportData';
import { exportBlocks } from './exportData';
import { toJson, toMarkdown, toText } from './formats';
import { toPdf } from './pdfWriter';
import { shareContent, type ShareType } from '../storage/share';

async function font(module: number): Promise<Uint8Array> {
  const asset = Asset.fromModule(module);
  await asset.downloadAsync();
  return new File(asset.localUri!).bytes();
}

export async function exportFile(name: string, type: ShareType, books: ExportBook[], kinds: ReadonlySet<ExportKind>): Promise<void> {
  if (type === 'json') return shareContent(name, type, toJson(books, kinds));
  const blocks = exportBlocks(books, kinds);
  if (type === 'txt') return shareContent(name, type, toText(blocks));
  if (type === 'md') return shareContent(name, type, toMarkdown(blocks));
  const [regular, bold] = await Promise.all([
    font(require('../../../assets/fonts/Lora-Regular.ttf')),
    font(require('../../../assets/fonts/Lora-Bold.ttf')),
  ]);
  return shareContent(name, type, toPdf(blocks, { regular, bold }, name));
}
