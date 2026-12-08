import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dropUnsaved, keepUnsaved, readUnsaved } from './unsaved.ts';
import { emptyDraft } from './draft.ts';

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };

test('a half-written slip survives closing the screen, and goes once saved or discarded', () => {
  const s = mem();
  const d = { ...emptyDraft(), customerName: 'प्रिया' };
  d.items[0] = { garment: 'blouse', measurements: { chest: 34 } };
  keepUnsaved(d, 1000, s);
  assert.deepEqual(readUnsaved(2000, s)?.items[0].measurements, { chest: 34 });
  dropUnsaved(s);
  assert.equal(readUnsaved(2000, s), undefined);
});

test('an empty slip is not kept, and a week-old one is forgotten', () => {
  const s = mem();
  keepUnsaved(emptyDraft(), 1000, s);
  assert.equal(readUnsaved(1000, s), undefined);
  const d = emptyDraft(); d.items[0].measurements.waist = 28;
  keepUnsaved(d, 0, s);
  assert.equal(readUnsaved(8 * 864e5, s), undefined);
});
