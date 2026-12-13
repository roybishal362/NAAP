// How full each coming day is: open orders due that day against what the shop finishes in a day (rate card).
// Used by the date picker so the tailor sees "2 of 2: full" before she promises a date.
import { capacityOn, inSeason, type RateCard } from '../agents/rateCard.ts';
import { localDay } from './schedule.ts';

export type Level = 'free' | 'last' | 'full' | 'over';
export interface DayLoad { day: string; count: number; cap: number; level: Level; season: boolean }

export function levelOf(count: number, cap: number, max: number): Level {
  if (count >= Math.max(cap, max)) return 'over';
  if (count >= cap) return 'full';
  return count === cap - 1 && count > 0 ? 'last' : 'free';
}

/** The next `days` days from `from` (a Date), with how many open orders are due on each. */
export function dayLoads(orders: { delivery?: string; status: string; id?: number }[], from: Date, days: number, card: RateCard, skipId?: number): DayLoad[] {
  const counts = new Map<string, number>();
  for (const o of orders) if (o.delivery && o.status !== 'delivered' && o.id !== skipId) counts.set(o.delivery, (counts.get(o.delivery) ?? 0) + 1);
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i, 12);
    const day = localDay(d), count = counts.get(day) ?? 0, cap = capacityOn(day, card);
    return { day, count, cap, level: levelOf(count, cap, card.capacity.max), season: inSeason(day, card) };
  });
}
