import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { daysFromToday, fmtDate, fmtNum, spokenNum, readback, receiptText } from './format.ts';
import { matchNames, toLatin } from './translit.ts';

describe('format', () => {
  it('tailor-style numbers', () => {
    assert.equal(fmtNum(34.5), '34½');
    assert.equal(fmtNum(12.25), '12¼');
    assert.equal(fmtNum(12.75), '12¾');
    assert.equal(fmtNum(28), '28');
    assert.equal(fmtNum(0.5), '½');
  });
  it('spoken Hindi numbers', () => {
    assert.equal(spokenNum(34.5, 'hi'), 'साढ़े 34');
    assert.equal(spokenNum(12.25, 'hi'), 'सवा 12');
    assert.equal(spokenNum(12.75, 'hi'), 'पौने 13');
    assert.equal(spokenNum(2.5, 'hi'), 'ढाई');
  });
  it('readback and receipt', () => {
    const o = { customerName: 'Priya', items: [{ garment: 'blouse', measurements: { chest: 34.5, waist: 28 } }], price: 800, advance: 200, delivery: '2026-12-04' };
    const r = readback(o, 'hi');
    assert.ok(r.includes('छाती साढ़े 34'));
    assert.ok(r.includes('शुक्रवार, 4 दिसंबर'));
    assert.ok(r.startsWith('Priya जी का ब्लाउज़: छाती साढ़े 34, कमर 28'));
    assert.ok(r.includes('800 रुपये, 200 एडवांस'));
    assert.ok(r.endsWith('सेव कर दूँ?'));
    assert.ok(readback({ customerName: 'प्रिया', items: [{ garment: 'kurti', measurements: { chest: 36 } }] }, 'hi').startsWith('प्रिया जी की कुर्ती: छाती 36'));
    const t = receiptText(o, 'Roy Tailors', '17');
    assert.ok(t.includes('छाती (Chest): 34½"'));
    assert.ok(t.includes('बाकी / Balance: ₹600'));
    const paid = receiptText({ ...o, payments: [{ amount: 400, at: Date.UTC(2026, 11, 3, 6) }, { amount: -50 }] }, 'Roy Tailors', '17');
    assert.ok(paid.includes('जमा / Paid: ₹400 · 3/12/2026'), paid);
    assert.ok(paid.includes('वापस / Refund: ₹50'));
    assert.ok(paid.includes('बाकी / Balance: ₹250'));
  });
});

describe('names', () => {
  it('Devanagari ↔ Latin', () => {
    assert.equal(toLatin('प्रिया'), 'priya');
    const list = [{ name: 'Priya' }, { name: 'Sunita Devi' }, { name: 'Pooja' }];
    assert.equal(matchNames('प्रिया', list)[0].item.name, 'Priya');
    assert.equal(matchNames('सुनीता', list)[0].item.name, 'Sunita Devi');
    assert.equal(matchNames('puja', list)[0].item.name, 'Pooja');
  });
});

describe('dates from untrusted records', () => {
  it('a wrong-typed delivery date never throws', () => {
    assert.equal(daysFromToday(20261213 as unknown as string), undefined);
    assert.equal(fmtDate({} as unknown as string, 'hi'), '');
    assert.equal(daysFromToday('2026-12-10', new Date(2026, 11, 8)), 2);
  });
});
