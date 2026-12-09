import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agreedAnswer, garmentSummary, isAgreed, makeNote, pocketPlacement, recordPocket } from './decisions.ts';
import { readBackup } from './backup.ts';
import type { Item } from './parse.ts';

test('a pocket request is recorded once on its garment and leaves other instructions intact', () => {
  const words = 'Left pocket for my phone';
  const item: Item = { garment: 'kurti', measurements: {}, requirements: { instructions: 'Match the stripe\n' + words } };
  const noted = recordPocket(item, words);
  assert.equal(noted.decisions?.length, 1);
  assert.equal(noted.decisions?.[0].text, words);
  assert.equal(noted.requirements?.instructions, 'Match the stripe');
  assert.deepEqual(recordPocket(noted, words), noted);
  assert.equal(recordPocket(item, 'What would a pocket cost?'), item);
});

test('only a specific answer can close a question and later corrections preserve the original answer', () => {
  const note = makeNote('Left pocket depth?');
  assert.equal(isAgreed({ ...note, doneAt: 2 }), false);
  assert.equal(agreedAnswer(note, '   '), note);
  const first = agreedAnswer(note, '7 inches', 2);
  const second = agreedAnswer(first, '6 inches', 3);
  assert.deepEqual(second.previousAnswers, [{ at: 2, text: '7 inches' }]);
  assert.equal(agreedAnswer(second, '6 inches', 4), second);
  const item: Item = { garment: 'kurti', measurements: {}, decisions: [makeNote('How much for full sleeves?', 'discussion'), { ...note, ...second }] };
  const slip = garmentSummary(item, 'en');
  assert.match(slip, /6 inches/);
  assert.doesNotMatch(slip, /7 inches|full sleeves/);
});

test('the kurti drawing uses the wearer’s confirmed side and omits a declined or ambiguous pocket', () => {
  const note = makeNote('बाईं जेब कितनी गहरी रखें?');
  assert.equal(pocketPlacement([note])?.side, 'left');
  const amended = (answer: string) => [{ ...note, ...agreedAnswer(note, answer) }];
  assert.equal(pocketPlacement(amended('Right side, six inches'))?.side, 'right');
  assert.equal(pocketPlacement(amended('No pocket')), undefined);
  assert.equal(pocketPlacement(amended('दोनों तरफ')), undefined);
  assert.equal(pocketPlacement(amended('Left or right')), undefined);
});

test('backup restores each garment’s private photo and decisions separately from older whole-order questions', () => {
  const id = 'a'.repeat(64);
  const first = makeNote('Left pocket?');
  const note = { ...first, ...agreedAnswer(agreedAnswer(first, '6 inches', 2), '7 inches', 3) };
  const order = { id: 1, customerId: 1, customerName: 'Priya', status: 'new',
    items: [{ garment: 'kurti', measurements: {}, referencePhotoId: id, referenceDetail: 'Match the neckline', decisions: [note] }, { garment: 'shirt', measurements: {} }],
    questions: [{ at: 1, text: 'Which delivery day?', doneAt: 2 }] };
  const backup = { customers: [{ id: 1, name: 'Priya', key: 'priya' }], orders: [order], photos: [{ id, data: 'data:image/jpeg;base64,AAAA' }] };
  const restored = readBackup(JSON.stringify(backup)).orders[0];
  assert.deepEqual(restored.items[0].decisions, [note]);
  assert.equal(restored.items[0].referenceDetail, 'Match the neckline');
  assert.equal(restored.items[0].referencePhotoId, id);
  assert.equal(restored.items[1].decisions, undefined);
  assert.equal(isAgreed(restored.questions![0]), false);
  assert.throws(() => readBackup(JSON.stringify({ ...backup, photos: [] })), /bad-photo/);
});
