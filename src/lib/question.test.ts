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
