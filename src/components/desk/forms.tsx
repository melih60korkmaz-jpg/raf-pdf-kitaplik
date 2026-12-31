import type { NoteInput } from '../../database/repositories/marksRepository';
import type { HighlightColor, Note, Quote, Word } from '../../types/models';
import { EntrySheet } from './EntrySheet';

interface Common {
  pageCount: number | null;
  onDelete?: () => void;
  onClose: () => void;
}

export function NoteForm({ note, page, onSave, ...props }: Common & { note?: Note; page: number; onSave: (note: NoteInput) => void }) {
  return (
    <EntrySheet
      {...props}
      title={note ? 'Notu düzenle' : 'Yeni not'}
      fields={[
        { key: 'title', label: 'Başlık' },
        { key: 'content', label: 'Not', multiline: true, required: true },
        { key: 'page', label: 'Sayfa', page: true },
      ]}
      initial={{ title: note?.title ?? '', content: note?.content ?? '', page: String(note?.pageNumber ?? page) }}
      color={note?.color ?? null}
      onSubmit={({ title, content, page: number }, color) => onSave({ title, content, color, pageNumber: Number(number) })}
    />
  );
}

export type QuoteInput = Pick<Quote, 'pageNumber' | 'text' | 'comment' | 'color' | 'isFavorite'>;

export function QuoteForm({ quote, page, text = '', onSave, ...props }: Common & { quote?: Quote; page: number; text?: string; onSave: (quote: QuoteInput) => void }) {
  return (
    <EntrySheet
      {...props}
      title={quote ? 'Alıntıyı düzenle' : 'Yeni alıntı'}
      fields={[
        { key: 'text', label: 'Alıntı', multiline: true, required: true },
        { key: 'comment', label: 'Yorumun', multiline: true },
        { key: 'page', label: 'Sayfa', page: true },
      ]}
      initial={{ text: quote?.text ?? text, comment: quote?.comment ?? '', page: String(quote?.pageNumber ?? page) }}
      color={quote ? quote.color : (null as HighlightColor | null)}
      onSubmit={(values, color) =>
        onSave({ text: values.text, comment: values.comment, color, pageNumber: Number(values.page), isFavorite: quote?.isFavorite ?? false })
      }
    />
  );
}

export type WordInput = Pick<Word, 'pageNumber' | 'word' | 'meaning' | 'example' | 'comment' | 'category' | 'isFavorite'>;

interface WordProps extends Common {
  entry?: Word;
  page: number;
  /** Okuyucuda seçilen kelime ve geçtiği cümle. */
  word?: string;
  example?: string;
  categories: string[];
  onSave: (word: WordInput) => void;
}

export function WordForm({ entry, page, word = '', example = '', categories, onSave, ...props }: WordProps) {
  return (
    <EntrySheet
      {...props}
      title={entry ? 'Kelimeyi düzenle' : 'Yeni kelime'}
      fields={[
        { key: 'word', label: 'Kelime', required: true },
        { key: 'meaning', label: 'Anlamı', multiline: true },
        { key: 'example', label: 'Örnek cümle', multiline: true },
        { key: 'comment', label: 'Açıklaman', multiline: true },
        { key: 'category', label: 'Kategori', suggestions: categories },
        { key: 'page', label: 'Sayfa', page: true },
      ]}
      initial={{
        word: entry?.word ?? word,
        meaning: entry?.meaning ?? '',
        example: entry?.example ?? example,
        comment: entry?.comment ?? '',
        category: entry?.category ?? '',
        page: String(entry?.pageNumber ?? page),
      }}
      onSubmit={({ page: number, ...values }) => onSave({ ...values, pageNumber: Number(number), isFavorite: entry?.isFavorite ?? false })}
    />
  );
}
