import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { addPayment, diffMeasurements, editMeasurements, fitHistory, markFitted, originalMeasurements, repeatBase, setStatus, undoStatus, upgradeOrder } from './history.ts';
import type { Item } from './parse.ts';

const T0 = Date.UTC(2026, 10, 1);
const day = 864e5;
const blouse = (m: Item['measurements']): Item => ({ garment: 'blouse', measurements: m });
const order = (over: Partial<ReturnType<typeof base>> = {}) => ({ ...base(), ...over });
const base = () => ({ status: 'new' as const, items: [blouse({ chest: 34.5, waist: 29, sleeve_length: 8 })], createdAt: T0, updatedAt: T0 });

describe('order history (data model v3)', () => {
  it('upgrades a v2 order with a stable id and a timeline, and keeps every old field', () => {
    const old = { ...base(), status: 'stitching' as const, updatedAt: T0 + day, price: 650 };
    const up = upgradeOrder(old);
    assert.match(up.uid!, /^[A-Za-z0-9-]{8,}$/);
    assert.deepEqual(up.statusHistory, [{ at: T0 + day, status: 'stitching' }]);
    assert.equal(up.price, 650);
    assert.equal(upgradeOrder(up).uid, up.uid, 'upgrading twice changes nothing');
  });

  it('appends status changes and undoes the last one', () => {
    let o = upgradeOrder(order());
    o = setStatus(o, 'cutting', T0 + 1);
    o = setStatus(o, 'ready', T0 + 2);
    assert.deepEqual(o.statusHistory!.map((h) => h.status), ['new', 'cutting', 'ready']);
    assert.equal(setStatus(o, 'ready', T0 + 3), o, 'same status is not a change');
    o = undoStatus(o, T0 + 4);
    assert.equal(o.status, 'cutting');
    assert.deepEqual(o.statusHistory!.map((h) => h.status), ['new', 'cutting']);
    assert.equal(undoStatus(undoStatus(o)).status, 'new');
    assert.equal(undoStatus(undoStatus(undoStatus(o))).status, 'new', 'never undoes past the first status');
  });

  it('keeps payments and refunds as events and refuses nonsense amounts', () => {
    let o = addPayment(order(), 300, T0 + 1, 'upi');
    o = addPayment(o, -100, T0 + 2, 'cash', 'refund for lining');
    assert.deepEqual(o.payments!.map((p) => p.amount), [300, -100]);
    for (const bad of [0, NaN, Infinity, 1e8]) assert.throws(() => addPayment(o, bad));
  });

  it('logs every measurement change with old → new, source and words heard', () => {
    const before = [blouse({ chest: 34.5, waist: 29 })];
    const after = [blouse({ chest: 35, sleeve_length: 7 })];
    const c = diffMeasurements(before, after, 'voice', T0, 'chest paintees');
    assert.deepEqual(c.map(({ field, from, to }) => [field, from, to]), [['chest', 34.5, 35], ['waist', 29, undefined], ['sleeve_length', undefined, 7]]);
    assert.ok(c.every((x) => x.source === 'voice' && x.heard === 'chest paintees'));
    assert.deepEqual(diffMeasurements(before, before, 'tap'), []);
  });

  it('an alteration after saving keeps the original fitting recoverable', () => {
    let o = order();
    o = editMeasurements(o, 0, { chest: 34.5, waist: 28.5, sleeve_length: 8 }, 'tap', T0 + 14 * day, 'trial: waist loose');
    o = editMeasurements(o, 0, { chest: 34.5, waist: 28.5, sleeve_length: 7.5 }, 'voice', T0 + 15 * day, undefined, 'baju saadhe saat');
    assert.deepEqual(originalMeasurements(o, 0), { chest: 34.5, waist: 29, sleeve_length: 8 });
    assert.equal(o.changes!.length, 2);
    assert.equal(editMeasurements(o, 0, { ...o.items[0].measurements }, 'tap'), o, 'no change, no log entry');
    assert.throws(() => editMeasurements(o, 3, {}, 'tap'));
  });

  it('fit history: first fitting, alteration with reason, fitted, then the next order', () => {
    let first = upgradeOrder(order());
    first = editMeasurements(first, 0, { chest: 34.5, waist: 28.5, sleeve_length: 8 }, 'tap', T0 + 14 * day, 'waist loose at trial');
    first = markFitted(first, 0, T0 + 30 * day);
    const second = upgradeOrder(order({ createdAt: T0 + 60 * day, updatedAt: T0 + 60 * day, items: [blouse({ chest: 35, waist: 28.5, sleeve_length: 7.5 })] }));
    const rows = fitHistory([second, first], 'blouse');
    assert.deepEqual(rows.map((r) => r.kind), ['first', 'alteration', 'fitted', 'first']);
    assert.equal(rows[0].measurements.waist, 29);
    assert.equal(rows[1].measurements.waist, 28.5);
    assert.equal(rows[1].reason, 'waist loose at trial');
    assert.deepEqual(fitHistory([first], 'kurti'), []);
  });

  it('a repeat order starts from the last fit marked good, not a later one-off', () => {
    const fitted = markFitted(order({ items: [blouse({ chest: 34.5, sleeve_length: 8 })] }), 0, T0 + 20 * day);
    const oneOff = order({ createdAt: T0 + 40 * day, updatedAt: T0 + 40 * day, items: [blouse({ chest: 34.5, sleeve_length: 11 })] });
    assert.deepEqual(repeatBase([fitted, oneOff], 'blouse'), { measurements: { chest: 34.5, sleeve_length: 8 }, from: 'fitted', at: T0 + 20 * day });
    assert.equal(repeatBase([oneOff], 'blouse')!.from, 'first', 'no fit marked yet: the latest measurements');
    assert.equal(repeatBase([], 'blouse'), undefined);
  });
});

describe('fitting log', async () => {
  const { withLog } = await import('./history.ts');
  it('records what each heard phrase changed, and nothing for chatter', () => {
    const d0 = { items: [blouse({})] };
    const d1 = withLog(d0, { items: [blouse({ chest: 38 })] }, 'voice', 'chest 38', T0);
    const d2 = withLog(d1, { ...d1, items: [blouse({ chest: 34 })] }, 'voice', 'nahi chest 34', T0 + 1);
    const d3 = withLog(d2, { ...d2 }, 'voice', 'umm', T0 + 2);
    assert.deepEqual(d3.changes!.map((c) => [c.from, c.to, c.heard]), [[undefined, 38, 'chest 38'], [38, 34, 'nahi chest 34']]);
  });
  it('fitting changes never count as alterations of the saved order', () => {
    const d = withLog({ items: [blouse({})] }, { items: [blouse({ chest: 34 })] }, 'voice', 'chest 34', T0 - 5);
    const saved = { ...base(), items: d.items, changes: d.changes };
    assert.deepEqual(fitHistory([saved], 'blouse').map((r) => r.kind), ['first']);
    assert.deepEqual(originalMeasurements(saved, 0), { chest: 34 });
  });
});

it('repeating a fit uses the snapshot on the date it was marked good, even after a later alteration', () => {
  const fitted = markFitted(upgradeOrder(order()), 0, T0 + day);
  const altered = editMeasurements(fitted,0,{chest:36,waist:30,sleeve_length:10},'tap',T0+2*day,'Different sleeve for this visit');
  assert.deepEqual(repeatBase([altered],'blouse')?.measurements, {chest:34.5,waist:29,sleeve_length:8});
  assert.deepEqual(fitHistory([altered],'blouse').at(-1)?.measurements,altered.items[0].measurements);
  assert.equal(repeatBase([altered],'kurti'),undefined);
});
