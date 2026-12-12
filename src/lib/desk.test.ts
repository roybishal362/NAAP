// Naap Call front desk: the model's reading is only applied after these checks.
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { checkDesk, deskGreeting, deskReply, femaleVoice, groundedName, heardGarments, recordedLines, rulesDesk, safeLine } from './desk.ts';
import type { Order } from './db.ts';

it('a name only counts when it was heard, in any script, without titles', () => {
  assert.equal(groundedName('Farhan', 'Farhan ke liye shirt, collar pandrah'), 'Farhan');
  assert.equal(groundedName('Meera', 'मीरा जी का नाप लेना है'), 'Meera', 'Latin answer, Devanagari words');
  assert.equal(groundedName('Guddi ki maa', 'Guddi ki maa ka blouse'), 'Guddi ki maa');
  assert.equal(groundedName('बबलू की मम्मी', 'बबलू की मम्मी का सूट सिलना है'), 'बबलू की मम्मी');
  assert.equal(groundedName('Pooja didi', 'Pooja didi ka blouse'), 'Pooja');
  assert.equal(groundedName('Mrs Kapoor', 'taking measurements for Mrs Kapoor'), 'Kapoor');
  assert.equal(groundedName('Meera', 'Suresh ji ki billing dikhao'), undefined, 'invented name is dropped');
  assert.equal(groundedName('Priya Sharma', 'Priya ka blouse'), undefined, 'every word must be heard');
  assert.equal(groundedName('', 'anything'), undefined);
  assert.equal(groundedName('Bablu', 'babalu ki mummy ka suit'), 'Bablu', 'one letter apart is the same name');
});

it('garments come from the words heard, in the order said', () => {
  assert.deepEqual(heardGarments('चलो अब कविता दीदी का कुर्ती का नाप'), ['kurti']);
  assert.deepEqual(heardGarments('Arjun ke liye sherwani aur pyjama banana hai'), ['sherwani', 'pyjama']);
  assert.deepEqual(heardGarments('Suresh ji ki billing dikhao'), []);
});

it('Naap always speaks in the female voice', () => {
  assert.equal(femaleVoice('सुरेश जी का बिल खोल रहा हूँ।'), 'सुरेश जी का बिल खोल रही हूँ।');
  assert.equal(femaleVoice('मैं आपकी मदद कर सकता हूँ'), 'मैं आपकी मदद कर सकती हूँ');
  assert.equal(femaleVoice('अभी दिखाता हूँ'), 'अभी दिखाती हूँ');
  assert.equal(femaleVoice('नाप लूँगा'), 'नाप लूँगी');
  assert.equal(femaleVoice('Ritu ka number nikal raha hoon, abhi bata dunga'), 'Ritu ka number nikal rahi hoon, abhi bata dungi');
  assert.equal(femaleVoice('मीरा जी का नाप शुरू करती हूँ'), 'मीरा जी का नाप शुरू करती हूँ', 'already right: unchanged');
});

it('a spoken line may not carry a number the tailor never said', () => {
  assert.equal(safeLine('Chest 36 likh diya', 'chest chhattis'), '');
  assert.equal(safeLine('Chest 36 likh diya', 'chest 36'), 'Chest 36 likh diya');
  assert.equal(safeLine('छाती ३६ लिख दी', 'chest 36'), 'छाती ३६ लिख दी', 'Devanagari digits match too');
  assert.equal(safeLine(undefined, 'x'), '');
});

it('the model never answers questions about the book, and unproven parts are dropped', () => {
  const bill = checkDesk({ intent: 'billing', name: 'Suresh', garments: [], say: 'सुरेश जी का बिल 700 है' }, 'सुरेश जी का बिल दिखाओ')!;
  assert.equal(bill.intent, 'billing');
  assert.equal(bill.name, 'Suresh');
  assert.equal(bill.say, '', 'no facts about orders or money from the model');
  const kurti = checkDesk({ intent: 'fitting', name: 'कविता', garments: ['kurta'], say: 'कविता जी का कुर्ती का नाप शुरू करता हूँ।' }, 'चलो अब कविता दीदी का कुर्ती का नाप')!;
  assert.deepEqual(kurti.garments, ['kurti'], 'the words win over the model');
  assert.equal(kurti.say, '', 'fitting confirmations use the fixed lines');
  const unsure = checkDesk({ intent: 'unclear', say: 'किसका ऑर्डर है, बता सकता हूँ?' }, 'woh wala order')!;
  assert.equal(unsure.say, 'किसका ऑर्डर है, बता सकती हूँ?', 'the model writes the question, in the female voice');
  assert.equal(checkDesk({ intent: 'wipe', name: 'X' }, 'hello')!.intent, 'unclear');
  assert.equal(checkDesk(null, 'x'), undefined);
});

it('without the model, Naap\'s own rules still route the first sentence', () => {
  const fit = rulesDesk('Suraj ji ka maap le rahe hain', [])!;
  assert.equal(fit.intent, 'fitting');
  assert.equal(fit.name, 'Suraj');
  const orders = [{ id: 1, customerId: 7, customerName: 'Suresh', items: [], status: 'stitching' } as unknown as Order];
  const bill = rulesDesk('Suresh ka kitna baaki hai', orders)!;
  assert.equal(bill.intent, 'billing');
  assert.equal(rulesDesk('blouse', [])!.intent, 'fitting');
  assert.equal(rulesDesk('chai le aao', []), undefined);
});

it('replies: confirmation, memory, and the next question', () => {
  const r = { intent: 'fitting' as const, name: 'Meera', garments: [], say: '', source: 'rules' as const };
  assert.equal(deskReply(r, 'hi'), 'ठीक है, Meera जी का नाप। कौन सा कपड़ा बनाना है?');
  assert.equal(deskReply({ ...r, garments: ['blouse'] }, 'hi', { returning: true, pastFit: true, twoMatches: false }), 'Meera जी का ब्लाउज़। पिछला नाप भी मेरे पास है। पहला नाप बताइए।');
  assert.equal(deskReply({ ...r, garments: ['blouse'] }, 'en'), "Meera's blouse. Tell me the first measurement.");
  assert.match(deskReply(r, 'hi', { returning: true, pastFit: true, twoMatches: false }), /पिछला नाप भी मेरे पास है/);
  assert.match(deskReply(r, 'en', { returning: true, pastFit: false, twoMatches: true }), /last four digits/);
  assert.equal(deskReply({ ...r, say: 'मीरा जी, कौन सा कपड़ा बनाना है?' }, 'hi'), 'मीरा जी, कौन सा कपड़ा बनाना है?');
  const a = deskGreeting('hi'), b = deskGreeting('hi');
  assert.notEqual(a, b, 'the greeting varies');
  assert.ok(recordedLines('hi').includes(a));
});

it('every fixed line has its recorded clip (run eval/make_voice_clips.mjs after changing a line)', async () => {
  const { readFileSync, existsSync } = await import('node:fs');
  const { clipUrl } = await import('./desk.ts');
  const manifest = JSON.parse(readFileSync(new URL('../../public/voice/lines.json', import.meta.url), 'utf8')) as Record<string, string>;
  for (const lang of ['hi', 'en'] as const) recordedLines(lang).forEach((line, i) => {
    assert.equal(manifest[clipUrl(lang, i)], line, 'recording matches the line');
    assert.ok(existsSync(new URL('../../public' + clipUrl(lang, i), import.meta.url)));
  });
});

it('"is this Priya Sharma?": only a bare yes or no counts as the answer', async () => {
  const { yesNo, isThis, linkedLine } = await import('./desk.ts');
  for (const y of ['हाँ', 'हाँ जी', 'जी हाँ, वही हैं', 'haan ji', 'yes', 'sahi hai', 'yes she is']) assert.equal(yesNo(y), 'yes', y);
  for (const n of ['नहीं', 'नहीं, नया ग्राहक है', 'nahi ji, koi aur', 'no, new customer']) assert.equal(yesNo(n), 'no', n);
  for (const x of ['है', 'chest 36', 'haan chest chhattis likh do aur kamar', 'Priya ji ka blouse']) assert.equal(yesNo(x), undefined, x);
  assert.equal(isThis('प्रिया शर्मा', 'hi'), 'क्या ये प्रिया शर्मा जी हैं?');
  assert.match(linkedLine('Priya Sharma', true, 'en'), /use the last fit/);
  assert.equal(linkedLine('Priya Sharma', false, 'hi'), 'ठीक है, Priya Sharma जी।');
  const r = { intent: 'fitting' as const, name: 'प्रिया', garments: ['blouse'], say: '', source: 'ai' as const };
  assert.equal(deskReply(r, 'hi', { returning: false, pastFit: false, twoMatches: false, confirmName: 'प्रिया शर्मा' }), 'प्रिया जी का ब्लाउज़। क्या ये प्रिया शर्मा जी हैं?');
});
