import { router, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';

/**
 * Kaydın sayfasını açar. Masaya okuyucudan gelindiyse arkada bekleyen okuyucuya dönülür;
 * aynı kitap için ikinci bir okuyucu açılmaz.
 */
export function useOpenPage() {
  const { inReader } = useLocalSearchParams<{ inReader?: string }>();
  return useCallback(
    (bookId: string, page: number) => {
      const params = { bookId, page: String(page) };
      if (inReader) router.dismissTo({ pathname: '/reader/[bookId]', params: { ...params, visit: String(Date.now()) } });
      else router.push({ pathname: '/reader/[bookId]', params });
    },
    [inReader],
  );
}
