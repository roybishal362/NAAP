import { it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from './parse.ts';
import { fittingPhrase } from './dictation.ts';
import { fieldLabel, askNext, askPair } from './format.ts';
import { setMyWords } from './words.ts';

const m = (t: string) => parse(t).items[0].measurements;
beforeEach(() => setMyWords({}, false));

it('understands the words tailors really use for each measurement, in Latin or Devanagari, with any spelling', () => {
  assert.deepEqual(m('chhati 34 kamar 28 kandha 15 puri lambai 42'), { chest: 34, waist: 28, shoulder: 15, length: 42 });
  assert.deepEqual(m('chati 34 kammar 28 kanda 15 poori lambai 42'), { chest: 34, waist: 28, shoulder: 15, length: 42 });
  assert.deepEqual(m('छाती 34 कमर 28 कंधा 15 पूरी लंबाई 42'), { chest: 34, waist: 28, shoulder: 15, length: 42 });
  assert.deepEqual(m('seat 38 jhul 40 teera 15'), { hip: 38, length: 40, shoulder: 15 });
  assert.deepEqual(m('bazu 22 baaju ka ghera 9'), { sleeve_length: 22, sleeve_round: 9 });
});

it('keeps the full length and the half length apart ("puri lambai", "adhi lambai")', () => {
  assert.deepEqual(m('puri lambai 42 adhi lambai 21'), { length: 42, half_length: 21 });
  assert.deepEqual(m('full length 42 half length 21'), { length: 42, half_length: 21 });
  assert.deepEqual(m('पूरी लंबाई 42 आधी लंबाई 21'), { length: 42, half_length: 21 });
});

it('hears the recognizer\'s usual slips: "west" for waist, "cheat" for chest', () => {
  assert.deepEqual(m('west 28'), { waist: 28 });
  assert.deepEqual(m('cheat 34 west 28'), { chest: 34, waist: 28 });
});

it('takes the number first or the name first, whichever way the tailor talks', () => {
  assert.deepEqual(m('34 chhati 28 kamar 15 kandha'), { chest: 34, waist: 28, shoulder: 15 });
  assert.deepEqual(m('34 chest 28 waist'), { chest: 34, waist: 28 });
  assert.deepEqual(m('kamar 28 chhati 34'), { waist: 28, chest: 34 });
  const r = parse('34 chhati 800 price');
  assert.deepEqual(r.items[0].measurements, { chest: 34 }); assert.equal(r.price, 800);
});

it('asks for two measurements at once and fills them in the order shown from bare numbers', () => {
  const item = { garment: 'kurta', measurements: {} };
  assert.deepEqual(askNext(item), ['chest', 'waist']);
  const say = (t: string) => fittingPhrase(t, { item: 0, pair: askNext(item) }, true).result.items[0].measurements;
  assert.deepEqual(say('34 28'), { chest: 34, waist: 28 });
  assert.deepEqual(say('34 and 28'), { chest: 34, waist: 28 });
  assert.deepEqual(say('चौंतीस अट्ठाईस'), { chest: 34, waist: 28 });
  assert.deepEqual(say('waist 28 chest 34'), { waist: 28, chest: 34 });           // named values still win over the order shown
  assert.deepEqual(say('34 chhati 28 kamar'), { chest: 34, waist: 28 });
  assert.deepEqual(askNext({ garment: 'kurta', measurements: { chest: 34 } }), ['waist', 'hip']);
});

it('does not guess when the numbers cannot be matched to the fields on screen', () => {
  const pair = askNext({ garment: 'kurta', measurements: {} });
  const r = fittingPhrase('34 28 15', { item: 0, pair }, true).result;
  assert.deepEqual(r.items[0].measurements, {});            // three numbers, two fields: nothing is written
  assert.ok(r.warnings.includes('unassigned-number'));
});

it('learns this shop\'s own words, and shows the shop\'s word instead of ours', () => {
  assert.deepEqual(m('ghera 36'), {});
  setMyWords({ chest: { also: ['ghera', 'dhad'], show: { en: 'Ghera', hi: 'घेरा' } } }, false);
  assert.deepEqual(m('ghera 36 kamar 28'), { chest: 36, waist: 28 });
  assert.deepEqual(m('dhad 36'), { chest: 36 });
  assert.equal(fieldLabel('chest', 'en'), 'Ghera');
  assert.equal(fieldLabel('chest', 'hi'), 'घेरा');
  assert.equal(fieldLabel('waist', 'en'), 'Waist');
});

it('while Naap waits for one measurement, one number goes to it and two numbers fill the two shown', () => {
  const item = { garment: 'kurta', measurements: { chest: 40, waist: 38 } };
  const pair = askPair(item, 'shoulder');
  assert.deepEqual(pair, ['shoulder', 'hip']);                        // the one asked for, then the next empty one
  const say = (t: string) => fittingPhrase(t, { item: 0, field: 'shoulder', awaiting: true, pair }, true).result.items[0]?.measurements;
  assert.deepEqual(say('17½'), { shoulder: 17.5 });
  assert.deepEqual(say('17½, 41'), { shoulder: 17.5, hip: 41 });
  assert.deepEqual(say('hip 41'), { hip: 41 });                       // a named value still goes where it is named
  assert.deepEqual(askPair({ garment: 'kurta', measurements: { shoulder: 17 } }, 'shoulder'), ['chest', 'waist']); // already taken: back to the usual pair
});
