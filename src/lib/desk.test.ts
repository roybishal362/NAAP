// Naap Call front desk: the model's reading is only applied after these checks.
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { checkDesk, deskGreeting, deskReply, femaleVoice, groundedName, heardGarments, recordedLines, rulesDesk, safeLine } from './desk.ts';
import type { Customer, Order } from './db.ts';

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
  // a pickup names a garment but is a book action, not a new fitting (seen when every model account was resting)
  assert.equal(rulesDesk('Kavita apna kurta le gayi', [])!.intent, 'status');
  assert.equal(rulesDesk('कविता अपना कुर्ता ले गई', [])!.intent, 'status');
  assert.equal(rulesDesk('Kavita ka kurta banana hai', [])!.intent, 'fitting');
});

it('replies: confirmation, memory, and the next question', () => {
  const r = { intent: 'fitting' as const, name: 'Meera', garments: [], say: '', source: 'rules' as const };
  assert.equal(deskReply(r, 'hi'), 'ठीक है, Meera जी का नाप। कौन सा कपड़ा बनाना है?');
  // Her last blouse fit is on screen as a suggestion: Naap says so and stops; the pause then asks "ब्लाउज़ · … यही लगाएँ?".
  assert.equal(deskReply({ ...r, garments: ['blouse'] }, 'hi', { returning: true, offered: true, twoMatches: false }), 'Meera जी का ब्लाउज़। पिछली बार का नाप मिल गया।');
  assert.equal(deskReply({ ...r, garments: ['blouse'] }, 'hi', { returning: true, twoMatches: false }), 'Meera जी का ब्लाउज़। ये पुराने ग्राहक हैं। पहला नाप बताइए।');
  assert.equal(deskReply({ ...r, garments: ['blouse'] }, 'en'), "Meera's blouse. Tell me the first measurement.");
  assert.equal(deskReply({ ...r, name: 'कविता', garments: ['kurti'] }, 'hi'), 'कविता जी की कुर्ती। पहला नाप बताइए।', 'की with a feminine garment');
  assert.match(deskReply({ ...r, name: 'Farhan', garments: ['shirt'] }, 'hi'), /^Farhan जी की शर्ट।/);
  assert.match(deskReply(r, 'en', { returning: true, twoMatches: true }), /last four digits/);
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
  assert.equal(linkedLine('Priya Sharma', 'en', 'offered'), 'Okay, Priya Sharma. I found the last fit.');
  assert.equal(linkedLine('प्रिया शर्मा', 'hi', 'measure'), 'ठीक है, प्रिया शर्मा जी। पहला नाप बताइए।');
  assert.equal(linkedLine('प्रिया शर्मा', 'hi', 'garment'), 'ठीक है, प्रिया शर्मा जी। कौन सा कपड़ा बनाना है?');
  const r = { intent: 'fitting' as const, name: 'प्रिया', garments: ['blouse'], say: '', source: 'ai' as const };
  assert.equal(deskReply(r, 'hi', { returning: false, twoMatches: false, confirmName: 'प्रिया शर्मा' }), 'प्रिया जी का ब्लाउज़। क्या ये प्रिया शर्मा जी हैं?');
  // Even with a fit to offer, the "is this …?" question comes first.
  assert.equal(deskReply(r, 'hi', { returning: false, offered: true, twoMatches: false, confirmName: 'प्रिया शर्मा' }), 'प्रिया जी का ब्लाउज़। क्या ये प्रिया शर्मा जी हैं?');
});

it('memory: a nickname finds the record to confirm; repeated fits count once; the newest fit is offered', async () => {
  const { resolveFittingCustomer, distinctFits, lastFit, savedFits } = await import('./fittingMemory.ts');
  const { nameKey } = await import('./translit.ts');
  const people = [
    { id: 1, name: 'बबीता देवी', key: nameKey('बबीता देवी'), homeName: 'गुड्डी की मम्मी', createdAt: 1 },
    { id: 2, name: 'Guddi Verma', key: nameKey('Guddi Verma'), createdAt: 1 },
  ] as unknown as Customer[];
  const byNick = resolveFittingCustomer(people, { customerName: 'गुड्डी की मम्मी' });
  assert.deepEqual(byNick.candidates?.map(c => c.id), [1], 'asked as "is this Babita Devi?", not linked silently');
  assert.equal(byNick.customer, undefined);
  assert.deepEqual(resolveFittingCustomer(people, { customerName: 'Guddi ki mummy' }).candidates?.map(c => c.id), [1], 'any script');
  assert.deepEqual(resolveFittingCustomer(people, { customerName: 'गुड्डी' }).candidates?.map(c => c.id), [2], 'a first name is a name, not a nickname');
  const blouse = (id: number, at: number, chest: number) => ({ id, customerId: 1, customerName: 'बबीता देवी', updatedAt: at, items: [{ garment: 'blouse', measurements: { chest, waist: 30 } }] });
  const orders = [blouse(1, 100, 34), blouse(15, 300, 34), blouse(9, 200, 36)] as unknown as Order[];
  const fits = distinctFits(savedFits(1, orders));
  assert.deepEqual(fits.map(f => f.order), [15, 9], 'the same numbers on #1 and #15 are one fit, the newest kept');
  assert.equal(lastFit(1, orders, 'blouse')?.order, 15);
  assert.equal(lastFit(1, orders, 'kurti'), undefined);
});

it('a sentence about a garment stays a fitting: the model and the rules both read it as a customer lookup', () => {
  for (const [said, name] of [['Sharma aunty ka kurta', 'Sharma'], ['Seema ji aa gayi, blouse', 'Seema'], ['customer ka naam Meera hai', 'Meera'],
    ['Anjali Verma ka salwar suit', 'Anjali Verma'], ['naap lena hai Anjali ka', 'Anjali'], ['नेहा जी आई हैं', 'नेहा'], ['Ab Rekha ji ki baari hai', 'Rekha']]) {
    const r = rulesDesk(said, [])!;
    assert.equal(r.intent, 'fitting', said);
    assert.equal(r.name, name, said);
    assert.equal(checkDesk({ intent: 'customer', name, garments: [] }, said)!.intent, 'fitting', said);
  }
  // "Meera's" grounds "Meera" (the model's answer was dropped before, leaving the parser's "Take Meera")
  assert.equal(rulesDesk("Take Meera's blouse measurement", [])!.name, 'Meera');
  assert.equal(checkDesk({ intent: 'fitting', name: 'Meera' }, "Take Meera's blouse measurement")!.name, 'Meera');
  // the customer is the mother, known by her child's name
  assert.equal(rulesDesk('Guddi ki mummy ka blouse', [])!.name, 'Guddi ki mummy');
  assert.equal(rulesDesk('गुड्डी की मम्मी का ब्लाउज़', [])!.name, 'गुड्डी की मम्मी');
  assert.equal(rulesDesk('Sonam ki didi ka lehenga', [])!.name, 'Sonam ki didi');
});

it('book questions still go to the book, with the name as said', () => {
  assert.equal(checkDesk({ intent: 'customer', name: 'Ritu' }, 'Ritu ji ka phone number')!.intent, 'customer');
  assert.equal(checkDesk({ intent: 'status', name: 'Neha' }, 'Neha ka lehenga ready hai?')!.intent, 'status');
  assert.equal(checkDesk({ intent: 'billing', name: 'Shabana' }, 'Shabana ji ki billing dikhao')!.intent, 'billing');
  const read = (s: string) => { const r = rulesDesk(s, [])!; return [r.intent, r.name]; };
  assert.deepEqual(read('Kamla ji ne 300 de diye'), ['payment', 'Kamla']);
  assert.deepEqual(read('Ritu ka hisaab'), ['billing', 'Ritu']);
  assert.deepEqual(read('Geeta ji ka bill banao'), ['billing', 'Geeta']);
  assert.deepEqual(read('Ritu ka order kab milega'), ['status', 'Ritu']);
  // a price question is not someone arriving ("aai" inside "silaai"), and money words keep the book
  assert.equal(checkDesk({ intent: 'billing', name: 'Meera' }, 'Meera ji ki silaai kitni hui')!.intent, 'billing');
  assert.equal(checkDesk({ intent: 'billing', name: 'Rahul' }, 'Rahul bhaai ka pant kitne ka hai')!.intent, 'billing');
  // no name is better than a wrong one
  assert.equal(rulesDesk('customer aayi hai', [])?.name, undefined);
  assert.equal(rulesDesk('naya customer aa gaya, blouse', [])!.name, undefined);
  assert.equal(rulesDesk('blouse ka gala deep rakhna', [])!.name, undefined);
  assert.equal(rulesDesk('accha, blouse ka naap', [])!.name, undefined);
  assert.equal(rulesDesk('pichla naap lo', []), undefined);
});
