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
  assert.equal(deskReply({ ...r, garments: ['blouse'] }, 'en'), "Meera's blouse. Tell me the first measurement.");
  assert.match(deskReply(r, 'hi', { returning: true, pastFit: true, twoMatches: false }), /पिछला नाप भी मेरे पास है/);
  assert.match(deskReply(r, 'en', { returning: true, pastFit: false, twoMatches: true }), /last four digits/);
  assert.equal(deskReply({ ...r, say: 'मीरा जी, कौन सा कपड़ा बनाना है?' }, 'hi'), 'मीरा जी, कौन सा कपड़ा बनाना है?');
  const a = deskGreeting('hi'), b = deskGreeting('hi');
  assert.notEqual(a, b, 'the greeting varies');
  assert.ok(recordedLines('hi').includes(a));
});
