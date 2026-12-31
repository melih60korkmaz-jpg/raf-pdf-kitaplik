import { useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import type { ReadingSessionControls } from '../pdf-reader/useReadingSession';
import { useSettings } from '../settings/SettingsProvider';
import { PAGE_DWELL } from '../statistics/sessionTracker';
import { elapsedOf, pauseTimer, remainingOf, resumeTimer, shouldAutoResume, startTimer, type Timer } from './timer';

const HEARTBEAT = 60_000;

export interface TimerSummary {
  seconds: number;
  pages: number;
  /** Hedef süre doldu mu, yoksa erken mi bitirildi. */
  reached: boolean;
}

/**
 * Okuyucudaki zamanlayıcı. İstatistiği ayrıca yazmaz: ölçülen okuma oturumunu başlatır, durdurur ve
 * işlerken canlı tutar. Durumu ayarlarda saklanır; uygulama kapanıp açılınca kaldığı yerden sürer.
 */
export function useReadingTimer(bookId: string, visible: number[], session: ReadingSessionControls) {
  const { settings, updateSetting } = useSettings();
  const [timer, setTimer] = useState<Timer | null>(settings.readingTimer);
  const [summary, setSummary] = useState<TimerSummary | null>(null);
  const current = useRef(timer);
  const stored = useRef(settings.readingTimer);
  stored.current = settings.readingTimer;

  const set = useCallback(
    (next: Timer | null) => {
      if (next === current.current) return;
      current.current = next;
      setTimer(next);
      // İşleyen sayaç, durdurulmuş hâliyle saklanır: uygulama birden kapanırsa kapalı geçen süre sayılmaz.
      updateSetting('readingTimer', next && pauseTimer(next, Date.now(), true));
    },
    [updateSetting],
  );

  const finish = useCallback(
    (now: number) => {
      const last = current.current;
      if (!last) return;
      const elapsed = elapsedOf(last, now);
      set(null);
      setSummary({ seconds: Math.round(elapsed / 1000), pages: last.pages.length, reached: elapsed >= last.target });
      session.stop();
      session.start();
    },
    [set, session],
  );

  const begin = (minutes: number) => {
    session.stop();
    session.start();
    set(startTimer(minutes, Date.now()));
  };
  const pause = () => {
    session.hold();
    if (current.current) set(pauseTimer(current.current, Date.now(), false));
  };
  const resume = () => {
    session.start();
    if (current.current) set(resumeTimer(current.current, Date.now()));
  };

  useFocusEffect(
    useCallback(() => {
      const on = () => {
        // Arada başka bir okuyucuda ilerlemiş veya bitirilmiş olabilir; geçerli olan saklanan durumdur.
        const saved = stored.current;
        current.current = saved;
        setTimer(saved);
        if (saved && shouldAutoResume(saved, Date.now())) set(resumeTimer(saved, Date.now()));
      };
      const off = () => current.current && set(pauseTimer(current.current, Date.now(), true));
      on();
      const subscription = AppState.addEventListener('change', (state) => void (state === 'active' ? on() : off()));
      return () => {
        subscription.remove();
        off();
      };
    }, [set]),
  );

  const running = timer?.since != null;
  useEffect(() => {
    if (!running || !current.current) return;
    const done = setTimeout(() => {
      finish(Date.now());
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }, remainingOf(current.current, Date.now()));
    // Zamanlayıcıyla okurken sayfada uzun kalmak da okumadır.
    const beat = setInterval(() => {
      session.touch();
      if (current.current) updateSetting('readingTimer', pauseTimer(current.current, Date.now(), true));
    }, HEARTBEAT);
    return () => {
      clearTimeout(done);
      clearInterval(beat);
    };
  }, [running, finish, session, updateSetting]);

  const keys = visible.map((page) => `${bookId}:${page}`).join();
  useEffect(() => {
    if (!running) return;
    const dwell = setTimeout(() => {
      const now = current.current;
      const fresh = keys.split(',').filter((key) => now && !now.pages.includes(key));
      if (now && fresh.length) set({ ...now, pages: [...now.pages, ...fresh] });
    }, PAGE_DWELL);
    return () => clearTimeout(dwell);
  }, [running, keys, set]);

  return { timer, summary, begin, pause, resume, finish: () => finish(Date.now()), closeSummary: () => setSummary(null) };
}
