/** Okuma zamanlayıcısı. Süre yalnızca `since` doluyken, yani okuyucu öndeyken ve duraklatılmamışken işler. */
export interface Timer {
  /** Hedef süre, ms. */
  target: number;
  /** Son başlatmaya kadar biriken süre, ms. */
  elapsed: number;
  since: number | null;
  /** Uygulama arka plana geçtiği veya okuyucudan çıkıldığı için durdu; dönünce kendiliğinden sürer. */
  auto: boolean;
  /** Son durum değişikliği. */
  at: number;
  /** Zamanlayıcı işlerken okunan sayfalar, "kitap:sayfa". */
  pages: string[];
}

export const PRESETS = [15, 25, 30, 45, 60];
export const MAX_MINUTES = 600;
/** Bundan uzun aradan sonra zamanlayıcı kendiliğinden sürmez. */
const AUTO_RESUME = 30 * 60_000;

export const startTimer = (minutes: number, now: number): Timer => ({
  target: minutes * 60_000, elapsed: 0, since: now, auto: false, at: now, pages: [],
});

export const elapsedOf = (timer: Timer, now: number) =>
  Math.min(timer.target, timer.elapsed + (timer.since === null ? 0 : Math.max(0, now - timer.since)));

export const remainingOf = (timer: Timer, now: number) => timer.target - elapsedOf(timer, now);

export function pauseTimer(timer: Timer, now: number, auto: boolean): Timer {
  if (timer.since === null) return timer;
  return { ...timer, elapsed: elapsedOf(timer, now), since: null, auto, at: now };
}

export const resumeTimer = (timer: Timer, now: number): Timer =>
  timer.since === null ? { ...timer, since: now, auto: false, at: now } : timer;

export const shouldAutoResume = (timer: Timer, now: number) => timer.since === null && timer.auto && now - timer.at <= AUTO_RESUME;

/** 754000 → "12:34"; kalan süre yukarı yuvarlanır ki sıfırda bitsin. */
export function clock(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  const two = (n: number) => String(n).padStart(2, '0');
  const hours = Math.floor(seconds / 3600);
  return `${hours ? `${hours}:` : ''}${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`;
}
