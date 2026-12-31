import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { listActivities } from '../../database/repositories/activityRepository';
import type { Activity } from '../../types/models';
import { useDatabase } from '../library/DatabaseContext';
import { useLibrary } from '../library/LibraryProvider';

/** Ekrana her dönüşte ve kitaplar değişince yeniden okunur. İlk okuma bitene kadar null. */
export function useActivities(bookId: string | null, limit: number) {
  const db = useDatabase();
  const { books, sessions } = useLibrary();
  const [items, setItems] = useState<Activity[] | null>(null);
  useFocusEffect(
    useCallback(() => void listActivities(db, bookId, limit).then(setItems, () => setItems([])), [db, bookId, limit, books, sessions]),
  );
  return items;
}
