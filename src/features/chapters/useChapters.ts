import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert } from 'react-native';

import * as repository from '../../database/repositories/chapterRepository';
import type { OutlineItem } from '../../services/pdf/protocol';
import type { Chapter } from '../../types/models';
import { useDatabase } from '../library/DatabaseContext';
import { chapterAt, chapterProgress } from './chapters';

/** Bir kitabın bölümleri ve okunan sayfalardan hesaplanan ilerlemeleri. */
export function useChapters(bookId: string, pageCount: number) {
  const db = useDatabase();
  const [stored, setStored] = useState<Chapter[]>([]);
  const [readPages, setReadPages] = useState<ReadonlySet<number>>(new Set());

  const reload = useCallback(async () => {
    setStored(await repository.listChapters(db, bookId));
    setReadPages(new Set(await repository.listReadPages(db, bookId)));
  }, [db, bookId]);
  useEffect(() => {
    reload().catch(() => {});
  }, [reload]);

  const run = (action: Promise<void>) => {
    action.then(reload).catch(() => Alert.alert('Kaydedilemedi', 'Lütfen tekrar deneyin.'));
  };
  const chapters = useMemo(() => chapterProgress(stored, pageCount, readPages), [stored, pageCount, readPages]);

  return {
    chapters,
    reload,
    importOutline: (items: OutlineItem[]) => run(repository.importOutline(db, bookId, items)),
    // Bölüm içine eklenen yeni bölüm, içinde bulunduğu bölümle aynı düzeyde başlar.
    add: (title: string, startPage: number) =>
      run(repository.addChapter(db, bookId, title, startPage, chapterAt(chapters, startPage)?.depth ?? 0)),
    edit: (id: string, title: string, startPage: number) => run(repository.updateChapter(db, id, title, startPage)),
    remove: (id: string) => run(repository.deleteChapter(db, id)),
    markRead: (pages: number[]) => {
      if (pages.every((page) => readPages.has(page))) return;
      repository.markPagesRead(db, bookId, pages).then(
        () => setReadPages((current) => new Set([...current, ...pages])),
        () => {},
      );
    },
  };
}

export type ChaptersStore = ReturnType<typeof useChapters>;
