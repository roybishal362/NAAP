import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recordGoesAt, KEEP_AFTER_DELIVERY_DAYS } from './db.ts';

test('call record retention: kept while the order is open, goes 30 days after it was delivered', () => {
  const day = 864e5;
  assert.equal(KEEP_AFTER_DELIVERY_DAYS, 30);
  assert.equal(recordGoesAt({ status: 'ready', statusHistory: [{ at: 1, status: 'new' }], updatedAt: 5 }), undefined);
  const delivered = { status: 'delivered' as const, statusHistory: [{ at: 1, status: 'new' as const }, { at: 10 * day, status: 'delivered' as const }], updatedAt: 99 * day };
  assert.equal(recordGoesAt(delivered), 40 * day);
  // delivered, taken back to ready, delivered again: the last delivery counts
  const twice = { ...delivered, statusHistory: [...delivered.statusHistory, { at: 12 * day, status: 'ready' as const }, { at: 20 * day, status: 'delivered' as const }] };
  assert.equal(recordGoesAt(twice), 50 * day);
  // no history: the last change stands in for the delivery time
  assert.equal(recordGoesAt({ status: 'delivered', updatedAt: 2 * day }), 32 * day);
});
