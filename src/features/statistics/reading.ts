import type { Book, ReadingSession } from '../../types/models.ts';

export const dayKey = (time: number) => {
  const d = new Date(time);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};

/** Yaz saati geçişlerinden etkilenmemek için gün gün takvimde geri gidilir. */
function daysAgo(now: number, count: number): number {
  const d = new Date(now);
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - count);
  return d.getTime();
}

export function secondsByDay(sessions: ReadingSession[]): Map<string, number> {
  const days = new Map<string, number>();
  for (const s of sessions) days.set(dayKey(s.startedAt), (days.get(dayKey(s.startedAt)) ?? 0) + s.duration);
  return days;
}

export function lastDays(sessions: ReadingSession[], count: number, now: number): Bucket[] {
  const days = secondsByDay(sessions);
  return Array.from({ length: count }, (_, i) => {
    const time = daysAgo(now, count - 1 - i);
    const date = new Date(time);
    return {
      time,
      label: date.toLocaleDateString('tr-TR', count <= 7 ? { weekday: 'short' } : { day: 'numeric', month: 'short' }),
      title: date.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' }),
      seconds: days.get(dayKey(time)) ?? 0,
    };
  });
}

/** Art arda okunan gün sayısı; bugün henüz okunmadıysa dünkü seri sürer. */
export function streak(sessions: ReadingSession[], now: number): number {
  const days = secondsByDay(sessions);
  const read = (i: number) => (days.get(dayKey(daysAgo(now, i))) ?? 0) > 0;
  let start = read(0) ? 0 : 1;
  let length = 0;
  while (read(start + length)) length++;
  return length;
}

export interface Bucket {
  time: number;
  /** Eksen etiketi ve dokununca yazılan ad. */
  label: string;
  title: string;
  seconds: number;
}

/** Pazartesiyle başlayan haftalar veya takvim ayları; sonuncusu içinde bulunulan dönem. */
export function periods(sessions: ReadingSession[], unit: 'week' | 'month', count: number, now: number): Bucket[] {
  const today = new Date(now);
  const start = (back: number) =>
    unit === 'month'
      ? new Date(today.getFullYear(), today.getMonth() - back, 1)
      : new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7) - back * 7);
  return Array.from({ length: count }, (_, i) => {
    const from = start(count - 1 - i);
    const time = from.getTime();
    const end = start(count - 2 - i).getTime();
    const short = from.toLocaleDateString('tr-TR', unit === 'month' ? { month: 'short' } : { day: 'numeric', month: 'short' });
    return {
      time,
      label: short,
      title: unit === 'month' ? from.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' }) : `${short} haftası`,
      seconds: sessions.reduce((sum, s) => (s.startedAt >= time && s.startedAt < end ? sum + s.duration : sum), 0),
    };
  });
}

/** Takvim sayfası: ayın günleri ve ilk günden önceki boş hücre sayısı (hafta pazartesi başlar). */
export function monthDays(now: number, offset: number) {
  const today = new Date(now);
  const first = new Date(today.getFullYear(), today.getMonth() + offset, 1);
  const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return {
    first: first.getTime(),
    leading: (first.getDay() + 6) % 7,
    dates: Array.from({ length: count }, (_, i) => new Date(first.getFullYear(), first.getMonth(), i + 1).getTime()),
  };
}

/** `time` gününden `now` gününe kadar geçen gün sayısı, ikisi de dahil. */
function daySpan(time: number, now: number): number {
  const noon = (t: number) => new Date(t).setHours(12, 0, 0, 0);
  return Math.round((noon(now) - noon(time)) / 86_400_000) + 1;
}

const AVERAGE_DAYS = 30;
const FORECAST_DAYS = 14;

/** Son 30 günün ortalaması, okunmayan günler dahil; daha yeni başlandıysa ilk okumadan bu yana. */
export function dailyAverage(sessions: ReadingSession[], now: number): number {
  const recent = sessions.filter((s) => daySpan(s.startedAt, now) <= AVERAGE_DAYS);
  if (!recent.length) return 0;
  const span = sessions.length > recent.length ? AVERAGE_DAYS : daySpan(Math.min(...recent.map((s) => s.startedAt)), now);
  return Math.round(recent.reduce((sum, s) => sum + s.duration, 0) / Math.max(1, span));
}

export interface Forecast {
  remaining: number;
  perDay: number;
  days: number;
  date: number;
}

/**
 * Kitabın son 14 gündeki okuma hızına göre kaba bitiş tahmini. Dayanak zayıfsa
 * (tek günlük okuma, çok yavaş ilerleme) tahmin verilmez.
 */
export function finishForecast(book: Book, sessions: ReadingSession[], now: number): Forecast | null {
  if (!book.pageCount || book.readingStatus !== 'reading') return null;
  const remaining = book.pageCount - Math.round(book.progress * book.pageCount);
  const recent = sessions.filter((s) => s.bookId === book.id && daySpan(s.startedAt, now) <= FORECAST_DAYS);
  const pages = recent.reduce((sum, s) => sum + s.pagesRead, 0);
  if (remaining <= 0 || !pages || new Set(recent.map((s) => dayKey(s.startedAt))).size < 2) return null;
  const perDay = pages / daySpan(Math.min(...recent.map((s) => s.startedAt)), now);
  const days = Math.ceil(remaining / perDay);
  if (days > 365) return null;
  const date = new Date(now);
  date.setDate(date.getDate() + days);
  return { remaining, perDay, days, date: date.getTime() };
}

export function readingSummary(sessions: ReadingSession[], books: Book[], goalMinutes: number, now: number) {
  const perBook = new Map<string, number>();
  for (const s of sessions) perBook.set(s.bookId, (perBook.get(s.bookId) ?? 0) + s.duration);
  const top = [...perBook].sort((a, b) => b[1] - a[1])[0];
  const days = secondsByDay(sessions);
  return {
    totalSeconds: sessions.reduce((sum, s) => sum + s.duration, 0),
    todaySeconds: days.get(dayKey(now)) ?? 0,
    pagesRead: sessions.reduce((sum, s) => sum + s.pagesRead, 0),
    averageSeconds: dailyAverage(sessions, now),
    longestSeconds: sessions.reduce((max, s) => Math.max(max, s.duration), 0),
    mostRead: top ? { book: books.find((b) => b.id === top[0]) ?? null, seconds: top[1] } : null,
    streak: streak(sessions, now),
    goalDaysThisWeek: lastDays(sessions, 7, now).filter((d) => d.seconds >= goalMinutes * 60).length,
  };
}

export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds} sn`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} dk`;
  return `${Math.floor(minutes / 60)} sa ${minutes % 60} dk`;
}
