import test from 'node:test';
import assert from 'node:assert/strict';
import { garmentPrices, priceItems } from './itemPrices.ts';

test('per-garment prices', () => {
  assert.deepEqual(garmentPrices('shirt 480, pant 380'), [{ garment: 'shirt', price: 480 }, { garment: 'pant', price: 380 }]);
  assert.deepEqual(garmentPrices('shirt ki silai 480 aur pant ka 380 rupay'), [{ garment: 'shirt', price: 480 }, { garment: 'pant', price: 380 }]);
  assert.deepEqual(garmentPrices('blouse chest 36'), []);
  assert.deepEqual(garmentPrices('2500 rupay'), []);
});

test('order total is the sum, advance stays on the total', () => {
  const d = { items: [{ garment: 'shirt', measurements: {} }, { garment: 'pant', measurements: {} }], active: 0, price: 380, advance: 200 };
  let r = priceItems(d, garmentPrices('shirt 480'));
  r = priceItems(r, garmentPrices('pant 380'));
  assert.equal(r.items[0].price, 480); assert.equal(r.items[1].price, 380); assert.equal(r.price, 860); assert.equal(r.advance, 200);
  assert.equal(priceItems({ items: [{ garment: 'shirt' }], price: 500 }, garmentPrices('shirt 480')).price, 500);
});
