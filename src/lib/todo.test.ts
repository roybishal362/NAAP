import test from 'node:test';
import assert from 'node:assert/strict';
import { todayTasks } from './todo.ts';
import { localDay } from './schedule.ts';

test('today to-do: late, due, trial, tell, collect, cut, most urgent first', () => {
  const now = new Date(2026, 11, 13, 10);
  const day = (n: number) => localDay(new Date(now.getTime() + n * 86400000));
  const base = { customerId: 1, createdAt: 1, updatedAt: 1, items: [{ garment: 'blouse', measurements: {} }] };
  const orders = [
    { ...base, id: 1, customerName: 'Rani', status: 'stitching', delivery: day(-2) },
    { ...base, id: 2, customerName: 'Sita', status: 'cutting', delivery: day(0) },
    { ...base, id: 3, customerName: 'Gita', status: 'ready', delivery: day(3), price: 500, advance: 200 },
    { ...base, id: 4, customerName: 'Mina', status: 'new', delivery: day(1), trial: day(0) },
    { ...base, id: 5, customerName: 'Done', status: 'delivered', delivery: day(-5) },
  ] as never[];
  const t = todayTasks(orders, 'hi', now);
  assert.deepEqual(t.map(x => x.kind), ['late', 'due', 'trial', 'tell', 'collect', 'cut']);
  assert.match(t[0].text, /Rani.*2 दिन लेट/);
  assert.match(t[4].text, /₹300/);
});
