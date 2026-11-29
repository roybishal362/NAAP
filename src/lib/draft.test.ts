import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { applyParse, emptyDraft } from './draft.ts';
import { parse } from './parse.ts';

const T = new Date(2026, 10, 29);
const say = (d: ReturnType<typeof emptyDraft>, s: string) => applyParse(d, parse(s, T)).draft;

describe('draft building across several utterances', () => {
  it('measurements spoken in pieces end up in one card, corrections win', () => {
    let d = emptyDraft();
    d = say(d, 'Priya blouse');
    d = say(d, 'chest saade 34');
    d = say(d, 'kamar 28 kandha 14');
    d = say(d, 'nahi chest 35 karo');
    assert.equal(d.customerName, 'Priya');
    assert.deepEqual(d.items, [{ garment: 'blouse', measurements: { chest: 35, waist: 28, shoulder: 14 } }]);
  });

  it('switching garment starts a new item; going back reuses it', () => {
    let d = emptyDraft();
    d = say(d, 'blouse chest 34');
    d = say(d, 'petticoat kamar 32');
    d = say(d, 'blouse lambai 15');
    assert.equal(d.items.length, 2);
    assert.deepEqual(d.items[0].measurements, { chest: 34, length: 15 });
    assert.deepEqual(d.items[1].measurements, { waist: 32 });
  });

  it('measurements before the garment name are kept', () => {
    let d = emptyDraft();
    d = say(d, 'chest 36 waist 30');
    d = say(d, 'kurti hai');
    assert.deepEqual(d.items, [{ garment: 'kurti', measurements: { chest: 36, waist: 30 } }]);
  });

  it('remove', () => {
    let d = emptyDraft();
    d = say(d, 'blouse chest 34 baju golai 12');
    d = say(d, 'baju golai hatao');
    assert.deepEqual(d.items[0].measurements, { chest: 34 });
  });
});
