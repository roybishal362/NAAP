// Logic behind the "bigger shops" preview (sample data only): a bulk uniform order split into standard sizes, with the
// children who fall outside a size measured one by one; and a counter change that must reach the cutter.
import type { Order } from './db.ts';
import { diffMeasurements, type Change } from './history.ts';
import type { FieldKey } from './vocab.ts';

export const STANDARD_CHEST = [24, 26, 28, 30, 32, 34, 36, 38, 40];
export interface Student { name: string; chest: number; length: number }
export interface SizeRow { size: number; count: number; names: string[] }

/**
 * A child takes the smallest standard size that is at least their chest + 1 inch of ease, if it is within 2 inches;
 * anyone further away (or longer than the size's usual length by 2 inches or more) is "made to measure".
 */
export function sizeSplit(kids: Student[]): { rows: SizeRow[]; custom: Student[] } {
  const rows = new Map<number, SizeRow>();
  const custom: Student[] = [];
  for (const k of kids) {
    const size = STANDARD_CHEST.find((s) => s >= k.chest + 1);
    const usualLength = size ? 15 + (size - 24) * 0.75 : 0;
    if (!size || size - (k.chest + 1) > 2 || k.length - usualLength >= 2) { custom.push(k); continue; }
    const r = rows.get(size) ?? { size, count: 0, names: [] };
    r.count++; r.names.push(k.name); rows.set(size, r);
  }
  return { rows: [...rows.values()].sort((a, b) => a.size - b.size), custom };
}

/** A sample school roll: deterministic, so the preview reads the same every time. */
export function sampleRoll(n = 120): Student[] {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const first = ['Aarav', 'Diya', 'Kabir', 'Anaya', 'Vihaan', 'Isha', 'Arjun', 'Meera', 'Reyansh', 'Sara', 'Ayaan', 'Tara', 'Dev', 'Zoya', 'Rohan', 'Kiara'];
  return Array.from({ length: n }, (_, i) => {
    const age = 8 + (i % 6);
    const chest = Math.round((22 + age * 1.1 + (rnd() - 0.5) * 4) * 2) / 2;
    const length = Math.round((13 + age * 0.9 + (rnd() - 0.5) * 2 + (i % 37 === 0 ? 3 : 0)) * 2) / 2;
    return { name: `${first[i % first.length]} ${String.fromCharCode(65 + (i % 26))}.`, chest, length };
  });
}

/** What the cutter must see when the counter changes a value after the sheet was printed: field, old → new, why, who. */
export function counterChange(o: Order, item: number, field: FieldKey, to: number, reason: string, now: number): Change[] {
  const after = o.items.map((it, i) => (i === item ? { ...it, measurements: { ...it.measurements, [field]: to } } : it));
  return diffMeasurements(o.items, after, 'tap', now, undefined, reason);
}
