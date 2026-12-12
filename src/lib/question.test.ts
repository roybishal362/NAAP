// The question agent: only vague tailoring talk reaches it, and its question is checked before Naap speaks.
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { checkQuestion, namesPart, vagueFitting } from './question.ts';

it('only a change without an exact value counts as vague fitting talk', () => {
  for (const t of ['neeche se thoda sa kam kar do', 'thoda short chahiye', 'kamar thodi dheeli rakhna', 'बाजू की लंबाई बढ़ा दो', 'gale ki gehrai kam karo', 'fitting thodi tight hai', 'kandhe pe thoda loose', 'peeche se thoda lamba'])
    assert.equal(vagueFitting(t), true, t);
  for (const t of ['chai thandi ho gayi', 'aapko kaisa gala chahiye?', 'chest 36 waist 31', 'kam se kam paanch din lagenge bhaiya ji', 'arre beta homework kiya?'])
    assert.equal(vagueFitting(t), false, t);
  assert.equal(namesPart('neeche se thoda kam'), true);
  assert.equal(namesPart('thoda kam'), false);
});

it('a question may mention only numbers that were said or are already on the slip', () => {
  const keys = ['length', 'waist'] as const;
  assert.deepEqual(checkQuestion({ question: 'लंबाई अभी 40 इंच है, कितनी रखनी है?', field: 'length' }, 'neeche se thoda kam', { length: 40 }, [...keys]),
    { text: 'लंबाई अभी 40 इंच है, कितनी रखनी है?', field: 'length' });
  assert.equal(checkQuestion({ question: 'लंबाई 39 कर दूँ?', field: 'length' }, 'neeche se thoda kam', { length: 40 }, [...keys]), undefined, 'never suggests a value');
  assert.deepEqual(checkQuestion({ question: 'कमर कितनी रखूँ? बता सकता हूँ', field: 'chest' }, 'kamar dheeli', {}, [...keys]),
    { text: 'कमर कितनी रखूँ? बता सकती हूँ', field: undefined }, 'female voice; unknown field dropped');
  assert.equal(checkQuestion({ question: null, field: null }, 'chai', {}, [...keys]), 'silent');
  assert.equal(checkQuestion('junk', 'x', {}, [...keys]), undefined);
});

it('the reply to "how much?": a small amount is a change BY it, a big number is the final value', async () => {
  const { readReply, direction } = await import('./question.ts');
  const { fittingPhrase } = await import('./dictation.ts');
  assert.equal(direction('neeche se thoda sa kam kar do'), 'down');
  assert.equal(direction('बाजू की लंबाई बढ़ा दो'), 'up');
  assert.equal(direction('ऊँचा गला'), undefined, 'higher neck = shallower: no direction guessed');
  const length = { field: 'length' as const, way: 'down' as const };
  // "neeche se thoda kam" → "कितनी कम?" → "एक इंच": length 1 inch less, which the rules propose as 40 → 39.
  const one = readReply('एक इंच', length, 40, 'hi');
  assert.deepEqual(one, { phrase: 'लंबाई 1 इंच कम' });
  const rel = fittingPhrase((one as { phrase: string }).phrase, { item: 0 }, true);
  assert.deepEqual(rel.relativeChange, { key: 'length', delta: -1 }, 'the rules read it as a change, not as length 1');
  assert.deepEqual(readReply('डेढ़ इंच', length, 40, 'hi'), { phrase: 'लंबाई 1.5 इंच कम' });
  assert.deepEqual(readReply('आधा इंच', length, 40, 'hi'), { phrase: 'लंबाई 0.5 इंच कम' });
  assert.deepEqual(readReply('दो इंच', length, 40, 'hi'), { phrase: 'लंबाई 2 इंच कम' }, '"दो" next to inches is two');
  assert.deepEqual(readReply('हाँ एक इंच और', length, 40, 'hi'), { phrase: 'लंबाई 1 इंच कम' });
  assert.deepEqual(readReply('एक इंच बढ़ा दो', length, 40, 'hi'), { phrase: 'लंबाई 1 इंच ज़्यादा' }, 'her own direction wins');
  assert.deepEqual(readReply('उनतालीस', length, 40, 'hi'), { phrase: 'लंबाई 39' }, 'the final value');
  assert.deepEqual(readReply('39 कर दो', length, 40, 'hi'), { phrase: 'लंबाई 39' });
  assert.deepEqual(readReply('one inch', { field: 'length', way: 'down' }, 40, 'en'), { phrase: 'Length 1 inch less' });
  // No direction anywhere: Naap asks which way, then "कम" finishes it.
  const which = readReply('एक इंच', { field: 'length' }, 40, 'hi');
  assert.deepEqual(which, { ask: 'लंबाई: 1 इंच कम, या ज़्यादा?', keep: { field: 'length', amount: 1 } });
  assert.deepEqual(readReply('कम', (which as { keep: { field: 'length'; amount: number } }).keep, 40, 'hi'), { phrase: 'लंबाई 1 इंच कम' });
  // Neck depth 7: 5 is a final value (not 7 + 5); with her own "कम" it is a change.
  assert.deepEqual(readReply('पाँच', { field: 'neck_front', way: 'up' }, 7, 'hi'), { phrase: 'आगे गला 5' });
  assert.deepEqual(readReply('दो इंच कम', { field: 'neck_front' }, 7, 'hi'), { phrase: 'आगे गला 2 इंच कम' });
  assert.deepEqual(readReply('थोड़ा कम', { field: 'waist' }, 30, 'hi'), { ask: 'कमर: कितने इंच कम?', keep: { field: 'waist', way: 'down' } });
  // Nothing on the slip yet: a small number is not a length.
  assert.deepEqual(readReply('एक इंच', length, undefined, 'hi'), { ask: 'लंबाई का पूरा नाप बोलिए।', keep: length });
  // Not a reply about the amount: normal handling goes on.
  for (const t of ['कमर तीस', 'chai le aao', 'नहीं', 'Priya ji ka blouse', 'नीचे से कितने इंच कम करनी है लंबाई'])
    assert.equal(readReply(t, length, 40, 'hi'), undefined, t);
});

it('without the model, the rules still tell which measurement and which way, and ask one question', async () => {
  const { guessField, fieldQuestion, direction } = await import('./question.ts');
  assert.equal(guessField('neeche se thoda sa kam kar do', 'kurti'), 'length');
  assert.equal(guessField('बाजू थोड़ी छोटी कर दो', 'blouse'), 'sleeve_length');
  assert.equal(guessField('baju thodi dheeli rakhna', 'blouse'), 'sleeve_round');
  assert.equal(guessField('peeche gala thoda gehra', 'blouse'), 'neck_back');
  assert.equal(guessField('gala thoda gehra karo', 'blouse'), 'neck_front');
  assert.equal(guessField('kamar thodi dheeli', 'kurti'), 'waist');
  assert.equal(guessField('fitting thodi tight hai', 'kurti'), undefined, 'the words do not say which: the model or the general question decides');
  assert.equal(guessField('mohri thodi kam', 'blouse'), undefined, 'a blouse has no mohri');
  assert.equal(fieldQuestion('length', direction('neeche se thoda kam'), 'hi'), 'लंबाई: कितने इंच कम? या पूरा नाप बोलिए।');
  assert.equal(fieldQuestion('waist', undefined, 'en'), 'Waist: say the new measurement.');
});
