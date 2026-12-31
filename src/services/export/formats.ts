import type { Block, ExportBook, ExportKind } from './exportData.ts';

export function toText(blocks: Block[]): string {
  const lines = blocks.map(({ style, text }, i) => {
    switch (style) {
      case 'title':
        return `${i ? '\n\n' : ''}${text}\n${'='.repeat(Math.min([...text].length, 60))}`;
      case 'section':
        return `\n${text}\n${'-'.repeat([...text].length)}`;
      case 'item':
        return `\n${text}`;
      case 'quote':
        return `“${text}”`;
      case 'meta':
        return `(${text})\n`;
      case 'text':
        return text;
    }
  });
  return `${lines.join('\n').replace(/\n{4,}/g, '\n\n\n')}\n`;
}

/** Kullanıcının yazdığı işaretler biçim olarak yorumlanmasın. */
const escape = (text: string) =>
  text
    .replace(/[\\`*_[\]<>#|~]/g, '\\$&')
    .replace(/^(\s*)([-+])/gm, '$1\\$2')
    .replace(/^(\s*\d+)([.)])(\s)/gm, '$1\\$2$3');

export function toMarkdown(blocks: Block[]): string {
  const parts = blocks.map(({ style, text }) => {
    const safe = escape(text);
    const line = safe.replace(/\s*\n\s*/g, ' ');
    switch (style) {
      case 'title':
        return `# ${line}`;
      case 'section':
        return `## ${line}`;
      case 'item':
        return `### ${line}`;
      case 'quote':
        return safe.split('\n').map((l) => `> ${l}`).join('\n');
      case 'meta':
        return `*${line}*`;
      case 'text':
        // Satır sonları korunur.
        return safe.replace(/([^\n])\n(?!\n)/g, '$1  \n');
    }
  });
  return `${parts.join('\n\n')}\n`;
}

/** Programların okuyacağı ham kayıtlar. Dosya yolu gibi cihaza özel alanlar yazılmaz. */
export function toJson(books: ExportBook[], kinds: ReadonlySet<ExportKind>, now = Date.now()): string {
  const iso = (time: number | null) => (time === null ? null : new Date(time).toISOString());
  const clean = (items: object[] = []) =>
    items.map((item) =>
      Object.fromEntries(
        Object.entries(item)
          .filter(([key]) => key !== 'bookId' && key !== 'position' && key !== 'sortOrder')
          .map(([key, value]) => [key, key.endsWith('At') ? iso(value) : value]),
      ),
    );
  const data = books.map(({ book, folder, records }) => {
    const { desk } = records;
    const all: Record<ExportKind, unknown> = {
      info: {
        status: book.readingStatus, folder: folder || null, pageCount: book.pageCount, favorite: book.isFavorite,
        addedAt: iso(book.addedAt), lastOpenedAt: iso(book.lastOpenedAt), completedAt: iso(book.completedAt),
      },
      summaries: clean(desk.summaries),
      notes: clean(records.notes),
      quotes: clean(desk.quotes),
      highlights: clean(records.highlights),
      chapters: clean(records.chapters),
      bookmarks: clean(records.bookmarks),
      words: clean(desk.words),
      review: clean(desk.reviews)[0] ?? null,
      history: clean(records.sessions),
      statistics: {
        progress: book.progress, pagesRead: records.readPages.length, sessions: records.sessions.length,
        seconds: records.sessions.reduce((sum, s) => sum + s.duration, 0),
      },
    };
    return { title: book.title, author: book.author, ...Object.fromEntries(Object.entries(all).filter(([key]) => kinds.has(key as ExportKind))) };
  });
  return `${JSON.stringify({ app: 'Okuraf', format: 1, exportedAt: iso(now), books: data }, null, 2)}\n`;
}
