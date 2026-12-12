import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backupSummary, readBackup } from './backup.ts';

const good = {
  settings: { shopName: 'Roy Tailors', lang: 'hi' },
  customers: [{ id: 1, key: 'priya', name: 'Priya', createdAt: 1 }],
  orders: [{ id: 7, customerId: 1, customerName: 'Priya', items: [{ garment: 'blouse', measurements: { chest: 34 } }], status: 'ready', createdAt: 1, updatedAt: 2 }],
  designs: [{ id: 3, title: 'Boat neck', garment: 'blouse', description: '', kind: 'offering', materials: [], updatedAt: 1, photo: 'data:image/jpeg;base64,AAAA' }],
  exportedAt: '2026-12-07T10:00:00.000Z',
};

test('a downloaded backup reads back exactly, photos included', () => {
  const b = readBackup(JSON.stringify(good, null, 2));
  assert.deepEqual(backupSummary(b), { customers: 1, orders: 1, designs: 1, names: ['Priya'], exportedAt: '2026-12-07' });
  assert.equal(b.orders[0].items[0].measurements.chest, 34);
  assert.equal(b.designs[0].photo, good.designs[0].photo);
  assert.equal(b.settings?.shopName, 'Roy Tailors');
});

test('anything that is not a Naap backup is refused before touching the shop data', () => {
  assert.throws(() => readBackup('hello'), /not-json/);
  assert.throws(() => readBackup('{"foo":1}'), /not-naap/);
  assert.throws(() => readBackup(JSON.stringify({ ...good, orders: [{ ...good.orders[0], status: 'lost' }] })), /bad-order/);
  assert.throws(() => readBackup(JSON.stringify({ ...good, orders: [{ ...good.orders[0], customerId: 99 }] })), /orphan-order/);
  assert.throws(() => readBackup(JSON.stringify({ ...good, customers: [{ id: 1, name: 'x' }] })), /bad-customer/);
});

test('an older backup without designs still restores', () => {
  const { designs: _drop, ...old } = good;
  assert.equal(readBackup(JSON.stringify(old)).designs.length, 0);
});

test('a hostile backup file: bad dates, remote photos, odd settings and junk are cleaned, not trusted', () => {
  const evil = {
    settings: { shopName: 7, lang: 'xx', voiceEngine: 'groq', micDevice: 'x', onboarded: false, theme: '<b>', accent: 'red', tailorName: 'Asha' },
    customers: [{ id: 1, key: 'priya', name: 'Priya', createdAt: 1, isAdmin: true }],
    orders: [{ id: 7, customerId: 1, customerName: 'Priya', status: 'new', createdAt: 1, updatedAt: 2, delivery: 20261213, price: -5,
      items: [{}, { garment: 'blouse', measurements: { chest: 34, waist: 8229, hack: 3 } }] }],
    designs: [{ id: 3, title: 'x', garment: 'blouse', kind: 'evil', photo: 'https://attacker.example/p.gif', materials: [] }],
  };
  const b = readBackup(JSON.stringify(evil));
  assert.equal(b.orders[0].delivery, undefined, 'a numeric date is dropped, so Home cannot crash on it');
  assert.equal(b.orders[0].price, undefined);
  assert.deepEqual(b.orders[0].items[0], { measurements: {} });
  assert.deepEqual(b.orders[0].items[1].measurements, { chest: 34 }, 'out-of-range and unknown fields are dropped');
  assert.equal(b.designs[0].photo, undefined, 'only embedded images are kept; a remote URL could track the shop');
  assert.equal(b.designs[0].kind, 'offering');
  assert.deepEqual(b.settings, { tailorName: 'Asha', theme: '<b>' }, 'device settings are never restored; the theme is checked by the screen');
  assert.equal((b.customers[0] as unknown as Record<string, unknown>).isAdmin, undefined);
});

test('duplicate ids or a huge file are refused', () => {
  assert.throws(() => readBackup(JSON.stringify({ ...good, customers: [good.customers[0], good.customers[0]] })), /bad-customer/);
  assert.throws(() => readBackup(JSON.stringify({ ...good, orders: [good.orders[0], good.orders[0]] })), /bad-order/);
  assert.throws(() => readBackup(' '.repeat(26 * 1024 * 1024)), /too-big/);
});

test('v3 history survives a backup round trip; an older backup is upgraded on restore', () => {
  const history = { uid: 'a1b2c3d4-0000-4000-8000-000000000001', statusHistory: [{ at: 1, status: 'new' }, { at: 5, status: 'ready' }],
    payments: [{ at: 3, amount: 300, method: 'upi' }, { at: 4, amount: -100, note: 'refund' }],
    changes: [{ at: 4, item: 0, field: 'chest', from: 34.5, to: 34, source: 'voice', heard: 'chest chautees', reason: 'trial' }],
    fitted: [{ item: 0, at: 6 }], questions: [{ at: 2, text: 'pocket depth?' }, { at: 3, text: 'lining colour?', doneAt: 4, answer: 'cream' }], sharedAt: 5, assignee: 'Reena' };
  const v3 = { ...good, customers: [{ ...good.customers[0], uid: 'c0ffee00-0000-4000-8000-000000000002' }], orders: [{ ...good.orders[0], ...history }] };
  const back = readBackup(JSON.stringify(readBackup(JSON.stringify(v3))));
  const { id: _id, customerId: _c, customerName: _n, items: _i, status: _s, createdAt: _ca, updatedAt: _ua, ...kept } = back.orders[0];
  assert.deepEqual(kept, history);
  assert.equal(back.customers[0].uid, 'c0ffee00-0000-4000-8000-000000000002');
  const old = readBackup(JSON.stringify(good));
  assert.match(old.orders[0].uid!, /^[A-Za-z0-9-]{8,}$/);
  assert.deepEqual(old.orders[0].statusHistory, [{ at: 2, status: 'ready' }]);
  assert.ok(old.customers[0].uid);
});

test('a tampered history refuses the whole file instead of losing part of it', () => {
  const o = good.orders[0];
  for (const bad of [{ payments: [{ at: 1, amount: 'lots' }] }, { payments: [{ at: 1, amount: 0 }] }, { statusHistory: [{ at: 1, status: 'gone' }] },
    { changes: [{ at: 1, item: 5, field: 'chest', to: 30, source: 'tap' }] }, { changes: [{ at: 1, item: 0, field: 'hack', to: 30, source: 'tap' }] },
    { changes: [{ at: 1, item: 0, field: 'chest', to: 30, source: 'magic' }] }, { fitted: [{ item: -1, at: 1 }] }, { payments: {} }, { questions: [{ at: 1, text: '' }] },
    { statusHistory: Array.from({ length: 501 }, (_, i) => ({ at: i, status: 'new' })) }])
    assert.throws(() => readBackup(JSON.stringify({ ...good, orders: [{ ...o, ...bad }] })), /bad-order/, JSON.stringify(bad).slice(0, 60));
  const odd = readBackup(JSON.stringify({ ...good, orders: [{ ...o, uid: '<script>' }] }));
  assert.notEqual(odd.orders[0].uid, '<script>', 'a malformed id is replaced, never stored');
});

test("the shop's own words travel with the backup, cleaned like everything else", () => {
  const b = readBackup(JSON.stringify({ ...good, words: { chest: { also: ['dhad', ' dhad ', 'x'.repeat(90)], show: { hi: 'घेरा' } }, hack: { also: ['y'] }, waist: 'no' } }));
  assert.deepEqual(b.words, { chest: { also: ['dhad', 'x'.repeat(40)], show: { hi: 'घेरा', en: undefined } } });
  assert.equal(readBackup(JSON.stringify(good)).words, undefined);
});

test('three garment groups keep their own sketch and cloth on restore', () => {
  const clothPhotoId = 'c'.repeat(64), sketch = [[[20, 30], [140, 100]]];
  const order = { ...good.orders[0], shipping: 49.5, advance: 0, items: [3,3,1].map((quantity,i) => ({
    garment: 'blouse', measurements: { chest: 34 }, quantity, ...(i === 1 && { clothPhotoId, sketch }),
  })) };
  const b = { ...good, orders: [order], photos: [{ id: clothPhotoId, data: 'data:image/jpeg;base64,AAAA' }] };
  const read = readBackup(JSON.stringify(b)).orders[0];
  assert.deepEqual(read.items, order.items);
  assert.equal(read.shipping, 49.5);
  assert.equal(read.advance, 0);
  assert.throws(() => readBackup(JSON.stringify({ ...b, photos: [] })), /bad-photo/);
  for (const invalid of [{ quantity: 0 }, { quantity: 1.5 }, { sketch: [[[100000, -3]]] }]) {
    assert.throws(() => readBackup(JSON.stringify({ ...b, orders: [{ ...order, items: [invalid] }] })), /bad-order/);
  }
});
