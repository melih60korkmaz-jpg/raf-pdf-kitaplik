import type { Activity } from '../../types/models.ts';
import { formatDate } from '../../utils/format.ts';
import { dayKey } from '../statistics/reading.ts';

/** Sıralı etkinlikleri gün başlıkları altında toplar. */
export function groupByDay(items: Activity[], now: number): { title: string; data: Activity[] }[] {
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const names = new Map([
    [dayKey(now), 'Bugün'],
    [dayKey(yesterday.getTime()), 'Dün'],
  ]);
  const days = new Map<string, Activity[]>();
  for (const item of items) {
    const day = days.get(dayKey(item.createdAt));
    if (day) day.push(item);
    else days.set(dayKey(item.createdAt), [item]);
  }
  return [...days].map(([key, data]) => ({ title: names.get(key) ?? formatDate(data[0].createdAt), data }));
}
