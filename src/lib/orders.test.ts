import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { balanceOf, collectedOn, duesByAge, garmentsLine, isLate, nextStatus, orderNo, readyMessage, shopDay, track, upiLink, waitingDays, waLink } from './orders.ts';
import type { Order } from './db.ts';

const NOW = new Date(2026, 11, 13, 10, 0);          // 13 Dec 2026, 10:00 local
const iso = (d: number) => { const x = new Date(NOW.getTime() + d * 864e5); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
let id = 0;
const o = (over: Partial<Order>): Order => ({ id: ++id, customerId: 1, customerName: 'Priya', items: [{ garment: 'blouse', measurements: {} }], status: 'new', createdAt: NOW.getTime() - 5 * 864e5, updatedAt: NOW.getTime(), ...over });

describe('order rules every screen shares', () => {
  it('numbers, balances and garments line', () => {
    assert.equal(orderNo({ id: 7 }), 'NP-0007');
    assert.equal(balanceOf(o({ price: 800, advance: 200, payments: [{ at: 1, amount: 300 }] })), 300);
    assert.equal(garmentsLine(o({ items: [{ garment: 'blouse', measurements: {} }, { garment: 'blouse', measurements: {} }, { garment: 'lehenga', measurements: {} }] }), 'hi'), '2 ब्लाउज़ + लहंगा');
    const two = o({ customerName: 'Babita', items: [{ garment: 'blouse', measurements: {} }, { garment: 'blouse', measurements: {} }] });
    assert.equal(garmentsLine(two, 'en'), '2 Blouses');
    assert.equal(garmentsLine(o({}), 'en'), 'Blouse');
    assert.match(readyMessage(two, { shopName: 'Tara' }, 'en'), /your 2 blouses are ready/);
    assert.match(readyMessage(o({}), { shopName: 'Tara' }, 'en'), /your blouse is ready/);
  });

  it('late means past due and not ready; ready waiting is not late', () => {
    assert.equal(isLate(o({ delivery: iso(-2), status: 'stitching' }), NOW), true);
    assert.equal(isLate(o({ delivery: iso(-2), status: 'ready' }), NOW), false);
    assert.equal(isLate(o({ delivery: iso(0), status: 'cutting' }), NOW), false, 'due today is not late yet');
    assert.equal(waitingDays(o({ status: 'ready', statusHistory: [{ at: NOW.getTime() - 4 * 864e5, status: 'ready' }] }), NOW.getTime()), 4);
  });

  it('one next step; trial is optional after stitching', () => {
    assert.equal(nextStatus('new'), 'cutting');
    assert.equal(nextStatus('stitching'), 'ready');
    assert.equal(nextStatus('trial'), 'ready');
    assert.equal(nextStatus('delivered'), undefined);
    assert.deepEqual(track(o({ status: 'stitching', delivery: iso(-1) }), NOW), { seg: ['d', 'd', 'c', '', '', ''], tone: 'late' });
  });

  it("the shop's day: to collect, collected today, due, ready, late, week load", () => {
    const today = NOW.getTime();
    const list = [
      o({ price: 900, advance: 300, delivery: iso(-2), status: 'stitching' }),                                  // late, owes 600
      o({ price: 450, advance: 200, delivery: iso(0), status: 'ready', statusHistory: [{ at: today - 864e5, status: 'ready' }] }), // ready, owes 250
      o({ price: 1100, advance: 500, delivery: iso(0), status: 'cutting', payments: [{ at: today - 3.6e6, amount: 300 }] }),   // due today, owes 300, paid 300 today
      o({ price: 650, advance: 650, status: 'delivered', delivery: iso(-3) }),                                  // paid
      o({ price: 400, advance: 100, createdAt: today - 3.6e6, delivery: iso(3) }),                              // booked today: advance 100
    ];
    const d = shopDay(list, NOW);
    assert.equal(d.toCollect, 600 + 250 + 300 + 300);
    assert.equal(d.toCollectOrders, 4);
    assert.equal(d.collectedToday, 300 + 100);
    assert.equal(d.late.length, 1);
    assert.deepEqual(d.dueToday.map((x) => x.status).sort(), ['cutting', 'ready']);
    assert.equal(d.ready.length, 1);
    assert.equal(d.readyBalance, 250);
    assert.equal(d.week[0].count, 2);
    assert.equal(d.week[3].count, 1);
    assert.equal(collectedOn([o({ payments: [{ at: today, amount: 300 }, { at: today, amount: -100 }] })], iso(0)), 200, 'refunds subtract');
  });

  it('dues by age', () => {
    const g = duesByAge([o({ price: 500, delivery: iso(4) }), o({ price: 500, delivery: iso(-3), status: 'ready' }), o({ price: 500, delivery: iso(-20), status: 'delivered' }), o({ price: 500, delivery: iso(-45), status: 'delivered' }), o({ price: 500, advance: 500 })], NOW);
    assert.deepEqual([g.notDue.length, g.week.length, g.month.length, g.older.length], [1, 1, 1, 1]);
  });

  it('ready message: balance and UPI, never measurements; UPI only for a valid ID', () => {
    const ord = o({ id: 7, customerName: 'तनुश्री', price: 780, status: 'ready', items: [{ garment: 'blouse', measurements: { chest: 34 } }, { garment: 'blouse', measurements: { chest: 34 } }] });
    const m = readyMessage(ord, { shopName: 'Meena Tailors', upiId: 'meena@okhdfc' }, 'hi');
    assert.match(m, /तनुश्री जी, आपके 2 ब्लाउज़ तैयार हैं।/);
    assert.match(m, /बाकी: ₹780/);
    assert.match(m, /meena@okhdfc/);
    assert.doesNotMatch(m, /34/);
    assert.doesNotMatch(readyMessage(ord, { shopName: 'X', upiId: 'not an id' }, 'hi'), /UPI/);
    assert.equal(upiLink('meena@okhdfc', 'Meena Tailors', 780, 'NP-0134'), 'upi://pay?pa=meena%40okhdfc&pn=Meena+Tailors&am=780.00&cu=INR&tn=NP-0134');
    assert.equal(upiLink('meena@okhdfc', 'X', 0, 'n'), undefined);
  });

  it('WhatsApp link never dials a masked sample number', () => {
    assert.equal(waLink('98310 00417', 'hi'), 'https://wa.me/919831000417?text=hi');
    assert.equal(waLink('98••• ••417', 'hi'), 'https://wa.me/?text=hi');
  });
});

describe('morning brief', async () => {
  const { briefText, collectableToday } = await import('./orders.ts');
  it('says the day in one breath from real figures', () => {
    const t = NOW.getTime();
    const list = [
      o({ customerName: 'बबीता देवी', items: [{ garment: 'blouse', measurements: {} }, { garment: 'blouse', measurements: {} }], price: 900, advance: 300, delivery: iso(-2), status: 'stitching' }),
      o({ price: 450, advance: 200, delivery: iso(0), status: 'ready', statusHistory: [{ at: t - 864e5, status: 'ready' }] }),
      o({ price: 1100, advance: 500, delivery: iso(0), status: 'cutting' }),
    ];
    const d = shopDay(list, NOW);
    assert.equal(collectableToday(d), 250 + 600);
    assert.equal(briefText(d, 'hi', NOW), 'आज 2 डिलीवरी हैं: 1 तैयार, 1 अभी बन रहा है। बबीता देवी के 2 ब्लाउज़ 2 दिन लेट हैं। आज ₹850 तक मिल सकते हैं।');
    assert.equal(briefText(shopDay([], NOW), 'en', NOW), 'No deliveries today.');
  });
  it('Hindi words agree with the garment (customers read them)', async () => {
    const { hiAgree } = await import('./orders.ts');
    const one = (garment: string) => ({ items: [{ garment, measurements: {} }] });
    assert.deepEqual(hiAgree(one('kurti')), { ka: 'की', aap: 'आपकी', hai: 'है', raha: 'रही' });
    assert.deepEqual(hiAgree(one('blouse')), { ka: 'का', aap: 'आपका', hai: 'है', raha: 'रहा' });
    assert.equal(hiAgree({ items: [one('kurti').items[0], one('salwar').items[0]] }).aap, 'आपके');
    assert.equal(hiAgree(one('sherwani')).ka, 'की');
  });
});
