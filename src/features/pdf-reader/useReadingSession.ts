import { useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';
import { AppState } from 'react-native';

import { createId } from '../../utils/format';
import { useLibrary } from '../library/LibraryProvider';
import { SessionTracker } from '../statistics/sessionTracker';

/** Okuyucu açıkken oturum ölçer; arka planda ve üstüne başka ekran açılınca durur. Dönen işlev her etkileşimde çağrılır. */
export function useReadingSession(bookId: string, initialPages: number[]) {
  const { addSession } = useLibrary();
  const tracker = useRef<SessionTracker | null>(null);
  const pages = useRef(initialPages);
  const save = useRef(addSession);
  save.current = addSession;

  useFocusEffect(useCallback(() => {
    const start = () => {
      tracker.current ??= new SessionTracker(pages.current, Date.now());
    };
    const stop = () => {
      const session = tracker.current?.finish(Date.now());
      tracker.current = null;
      if (session) save.current({ id: createId(), bookId, ...session }).catch(() => {});
    };
    start();
    const subscription = AppState.addEventListener('change', (state) => (state === 'active' ? start() : stop()));
    return () => {
      subscription.remove();
      stop();
    };
  }, [bookId]));

  return useCallback((visible?: number[]) => {
    if (visible) pages.current = visible;
    tracker.current?.activity(Date.now(), pages.current);
  }, []);
}
