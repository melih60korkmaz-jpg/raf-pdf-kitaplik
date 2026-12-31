import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef } from 'react';
import { AppState } from 'react-native';

import { createId } from '../../utils/format';
import { useLibrary } from '../library/LibraryProvider';
import { SessionTracker } from '../statistics/sessionTracker';

export interface ReadingSessionControls {
  /** Okuma etkinliği; `visible` o an görünen sayfalar. */
  touch(visible?: number[]): void;
  start(): void;
  /** Oturumu bitirip kaydeder. */
  stop(): void;
  /** Oturumu bitirir ve sayfa çevrilene ya da `start` çağrılana kadar yenisini başlatmaz. */
  hold(): void;
}

/** Okuyucu açıkken oturum ölçer; arka planda ve üstüne başka ekran açılınca durur. */
export function useReadingSession(bookId: string, initialPages: number[]): ReadingSessionControls {
  const { addSession } = useLibrary();
  const tracker = useRef<SessionTracker | null>(null);
  const pages = useRef(initialPages);
  const save = useRef(addSession);
  save.current = addSession;

  const held = useRef(false);
  const controls = useMemo<ReadingSessionControls>(() => {
    const start = () => {
      held.current = false;
      tracker.current ??= new SessionTracker(pages.current, Date.now());
    };
    const stop = () => {
      const session = tracker.current?.finish(Date.now());
      tracker.current = null;
      if (session) save.current({ id: createId(), bookId, ...session }).catch(() => {});
    };
    return {
      start,
      stop,
      hold: () => {
        stop();
        held.current = true;
      },
      touch: (visible) => {
        const turned = !!visible && visible.join() !== pages.current.join();
        if (visible) pages.current = visible;
        if (held.current && turned) start();
        tracker.current?.activity(Date.now(), pages.current);
      },
    };
  }, [bookId]);

  useFocusEffect(
    useCallback(() => {
      const resume = () => !held.current && controls.start();
      resume();
      const subscription = AppState.addEventListener('change', (state) => void (state === 'active' ? resume() : controls.stop()));
      return () => {
        subscription.remove();
        controls.stop();
      };
    }, [controls]),
  );

  return controls;
}
