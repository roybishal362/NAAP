import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { billTotals, dialNumber, materialAmount } from './billing.ts';
import { receiptText } from './format.ts';

describe('itemized bills', () => {
  const lining = { name: 'Lining', quantity: 2.5, unit: 'm', rate: 125.5 };
  it('adds materials and stitching once, then deducts the advance', () => {
    assert.deepEqual(billTotals({ price:800, materials:[lining], advance:200 }), {materialCost:313.75,total:1113.75,paid:200,balance:913.75});
    assert.deepEqual(billTotals({ price:800, advance:200 }), {materialCost:0,total:800,paid:200,balance:600});
  });
  it('later payments and refunds change the balance (the ₹920 example)', () => {
    const bill = { price:800, materials:[{ name:'lining', quantity:1, unit:'m', rate:120 }], advance:200 };
    assert.equal(billTotals(bill).balance, 720);
    assert.equal(billTotals({ ...bill, payments:[{ amount:300 }] }).balance, 420);
    assert.equal(billTotals({ ...bill, payments:[{ amount:300 }, { amount:-100 }] }).balance, 520);
    assert.equal(billTotals({ ...bill, payments:[{ amount:0.1 }, { amount:0.2 }] }).paid, 200.3);
  });
  it('charges shipping once for a whole order and retains an explicit zero advance', () => {
    const value = { items: [{ garment: 'blouse', quantity: 3, measurements: {} }], price: 1200, shipping: 50.25, materials: [lining], advance: 0 };
    assert.deepEqual(billTotals(value), { materialCost: 313.75, total: 1564, paid: 0, balance: 1564 });
    const receipt = receiptText(value, 'Naap', '17');
    for (const part of ['Pieces: 3', 'Shipping: ₹50.25', 'Advance: ₹0', 'Balance: ₹1,564']) assert.ok(receipt.includes(part));
    assert.equal(billTotals({ shipping: 80 }).balance, 80);
    assert.equal(billTotals({ shipping: 0 }).total, 0);
  });
  it('rounds each material to paise and supports a materials-only order', () => {
    const small = { ...lining, quantity:0.125, rate:10.52 };
    assert.equal(materialAmount(small),1.32);
    assert.equal(billTotals({materials:[small,small]}).total,2.64);
    assert.equal(billTotals({}).total,undefined);
    assert.equal(billTotals({price:0}).total,0);
  });
  it('shares the recorded studio, design and bill amounts', () => {
    const receipt = receiptText({ customerName:'Leena',address:'House 22',studio:{ shopName:'Old studio',tailorName:'Mira' },
      items:[{garment:'kurti',design:'Boat neck',measurements:{}}], materials:[lining],price:800,advance:200 }, 'New studio','11');
    for (const part of ['Old studio','Mira','House 22','Boat neck','2.5 m','₹125.50','₹313.75','₹1,113.75','₹913.75']) assert.ok(receipt.includes(part));
    assert.ok(!receipt.includes('New studio'));
    assert.equal(dialNumber('+91 98765 00001'),'919876500001');
    assert.equal(dialNumber('9876500001'),'919876500001');
  });
});
