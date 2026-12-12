import { bookedOn, localDay } from './schedule.ts';
import type { Order } from './db.ts';

export type DateField = 'booked' | 'delivery';
export const orderDate = (order: Order, field: DateField) => field === 'booked' ? bookedOn(order) : order.delivery;

export function orderDateCounts(orders: Order[], field: DateField) {
  const counts = new Map<string, number>();
  for (const order of orders) {
    const date = orderDate(order, field);
    if (date) counts.set(date, (counts.get(date) ?? 0) + 1);
  }
  return counts;
}

/** A Monday-first month grid. Local noon keeps a date stable across daylight-saving transitions. */
export function monthGrid(month: Date): (string | null)[] {
  const year = month.getFullYear(), index = month.getMonth();
  const first = new Date(year, index, 1, 12);
  const length = new Date(year, index + 1, 0, 12).getDate();
  const offset = (first.getDay() + 6) % 7;
  return Array.from({ length: Math.ceil((length + offset) / 7) * 7 }, (_, i) => {
    const day = i - offset + 1;
    return day < 1 || day > length ? null : localDay(new Date(year, index, day, 12));
  });
}
