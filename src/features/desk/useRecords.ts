import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert } from 'react-native';

import { listChapters } from '../../database/repositories/chapterRepository';
import { deleteRecord, listRecords, saveRecord, type DeskKind, type DeskRecords } from '../../database/repositories/deskRepository';
import type { Chapter } from '../../types/models';
import { createId } from '../../utils/format';
import { chapterAt, chapterProgress } from '../chapters/chapters';
import { useDatabase } from '../library/DatabaseContext';
import { useLibrary } from '../library/LibraryProvider';

export const reportError = () => Alert.alert('Kaydedilemedi', 'Lütfen tekrar deneyin.');

type Fields<K extends DeskKind> = Omit<DeskRecords[K], 'id' | 'bookId' | 'createdAt' | 'updatedAt'>;

/** Kayıt ekler; listesi gerekmeyen yerlerde (okuyucu) tek başına kullanılır. */
export function useAddRecord() {
  const db = useDatabase();
  return useCallback(
    <K extends DeskKind>(kind: K, bookId: string, fields: Fields<K>) => {
      const now = Date.now();
      return saveRecord(db, kind, { ...fields, id: createId(), bookId, createdAt: now, updatedAt: now } as unknown as DeskRecords[K]);
    },
    [db],
  );
}

/** Kitap Masası kayıtları; ekrana her dönüşte ve her değişiklikte yeniden okunur. `bookId` null ise bütün kitaplar. */
export function useRecords<K extends DeskKind>(kind: K, bookId: string | null) {
  const db = useDatabase();
  const addRecord = useAddRecord();
  const [items, setItems] = useState<DeskRecords[K][] | null>(null);
  const reload = useCallback(async () => setItems(await listRecords(db, kind, bookId)), [db, kind, bookId]);
  useFocusEffect(useCallback(() => void reload().catch(() => setItems([])), [reload]));
  const run = (action: Promise<void>) => void action.then(reload).catch(reportError);
  return {
    /** İlk okuma bitene kadar null. */
    items,
    add: (book: string, fields: Fields<K>) => run(addRecord(kind, book, fields)),
    update: (record: DeskRecords[K], changes: Partial<Fields<K>>) => run(saveRecord(db, kind, { ...record, ...changes, updatedAt: Date.now() })),
    remove: (id: string) => run(deleteRecord(db, kind, id)),
  };
}

/** (kitap, sayfa) → bölüm adı. */
export function useChapterNames(bookId: string | null) {
  const db = useDatabase();
  const { books } = useLibrary();
  const [chapters, setChapters] = useState<Chapter[]>([]);
  useFocusEffect(useCallback(() => void listChapters(db, bookId).then(setChapters, () => {}), [db, bookId]));
  return useCallback(
    (book: string, page: number) => {
      const pageCount = books.find((b) => b.id === book)?.pageCount ?? 0;
      const own = chapterProgress(chapters.filter((c) => c.bookId === book), Math.max(pageCount, page), new Set());
      return chapterAt(own, page)?.title ?? null;
    },
    [chapters, books],
  );
}
