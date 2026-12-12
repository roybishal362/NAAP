import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Conversation } from './conversation.ts';
import { emptyDraft, type Draft } from './draft.ts';

function session() {
  const c = new Conversation('hi');
  let d: Draft = emptyDraft();
  const said: string[] = [];
  const hear = (t: string) => { const s = c.hear(t, d, 'listening'); d = s.draft; if (s.say) said.push(s.say); return s; };
  const pause = () => { const p = c.prompt(d); if (p) said.push(p); return p; };
  return { c, hear, pause, said, m: () => d.items[0].measurements as Record<string, number>, d: () => d };
}

test('stays silent while she talks, reads back at the pause, approves on हाँ', () => {
  const s = session();
  s.hear('छाती चौंतीस'); s.hear('कमर अट्ठाईस');
  assert.deepEqual(s.said, []);
  assert.equal(s.pause(), 'छाती 34, कमर 28। लिख दूँ?');
  assert.equal(s.pause(), null, 'never asks the same thing twice');
  const step = s.hear('हाँ');
  assert.deepEqual(step.confirmed, ['0.chest', '0.waist']);
  assert.ok(s.c.isApproved(s.d(), 0, 'chest'));
  assert.equal(s.pause(), null);
});

test('“नहीं, तीस” after a read-back fixes the last value read', () => {
  const s = session();
  s.hear('छाती चौंतीस'); s.hear('कमर अट्ठाईस'); s.pause();
  s.hear('नहीं, तीस');
  assert.equal(s.m().waist, 30);
  assert.equal(s.m().chest, 34);
  assert.ok(s.c.isApproved(s.d(), 0, 'chest'), 'the untouched value is approved by moving on');
  assert.equal(s.pause(), 'कमर 30। सही है?');
});

test('a bare “नहीं” for one value removes it and asks for it again', () => {
  const s = session();
  s.hear('कंधा साढ़े चौदह'); s.pause();
  s.hear('नहीं');
  assert.equal(s.m().shoulder, undefined);
  assert.equal(s.said.at(-1), 'कंधा फिर से बोलिए');
  s.hear('पंद्रह');
  assert.equal(s.m().shoulder, 15);
});

test('a bare “नहीं” for several values asks which one, and keeps them', () => {
  const s = session();
  s.hear('छाती चौंतीस'); s.hear('कमर अट्ठाईस'); s.pause();
  s.hear('नहीं');
  assert.equal(s.said.at(-1), 'कौन सा नाप बदलूँ?');
  assert.equal(s.m().chest, 34);
  s.hear('कमर तीस');
  assert.equal(s.m().waist, 30);
  assert.match(s.pause()!, /कमर 30/);
});

test('moving on to the next measurement approves the open read-back', () => {
  const s = session();
  s.hear('छाती चौंतीस'); s.pause();
  const step = s.hear('कंधा चौदह');
  assert.deepEqual(step.confirmed, ['0.chest']);
  assert.equal(s.pause(), 'कंधा 14। सही है?');
});

test('chatter during a read-back changes nothing and does not re-ask', () => {
  const s = session();
  s.hear('छाती चौंतीस'); s.pause();
  s.hear('दीदी चाय लोगी');
  assert.equal(s.pause(), null);
  assert.ok(s.c.asked);
  s.hear('ठीक है');
  assert.ok(s.c.isApproved(s.d(), 0, 'chest'));
});

test('a field said in one breath and the value in the next', () => {
  const s = session();
  s.hear('पीछे गला'); s.hear('नौ');
  assert.equal(s.m().neck_back, 9);
});

test('a correction inside one phrase keeps only the final value and reads back once', () => {
  const s = session();
  s.hear('बाजू ग्यारह नहीं साढ़े ग्यारह');
  assert.equal(s.m().sleeve_length, 11.5);
  assert.equal(s.pause(), 'बाजू साढ़े 11। लिख दूँ?');
});

test('a suspicious value is asked about on its own, before any read-back', () => {
  const s = session();
  s.c.prev = { '-': { chest: 34 } };
  s.hear('छाती अड़तीस');
  assert.match(s.pause()!, /पिछली बार 34 थी, अब 38/);
  s.hear('हाँ');
  assert.ok(s.c.isApproved(s.d(), 0, 'chest'));
  assert.equal(s.pause(), null);
});

test('“हो गया” moves to the full review and drops open questions', () => {
  const s = session();
  s.hear('नाम प्रिया'); s.hear('छाती चौंतीस'); s.pause();
  const step = s.hear('हो गया');
  assert.equal(step.action, 'review');
  assert.equal(s.c.asked, null);
});

test('a measurement name stops waiting after unrelated talk', () => {
  const s = session();
  s.hear('छाती'); s.hear('उसके लिए क्या हुआ'); s.hear('हर एपिसोड में सीख ले');
  s.hear('बाईस');
  assert.equal(s.m().chest, undefined);
});
test('a recognizer-padded “अठारह सौ” after a field is read as 18', () => {
  const s = session();
  s.hear('बटम अठारह सौ');
  assert.equal(s.m().bottom, 18);
});
test('real-recording phrases: पूरी लंबाई, सीट की गोलाई, बाहें, Bengali numbers', () => {
  const s = session();
  s.hear('पैर की पूरी लम्बाई छत्तीस'); s.hear('सिटकी गुलाई छेचल्लिश'); s.hear('बाहें दश'); s.hear('बटम आठारो');
  assert.deepEqual(s.m(), { length: 36, hip: 46, sleeve_length: 10, bottom: 18 });
});
test('a value repeated while reading the tape counts once', () => {
  const s = session();
  s.hear('शिटकी गुला है'); s.hear('45 45');
  assert.equal(s.m().hip, 45);
});
test('in a pant, “गोला 46” is the seat round', () => {
  const s = session();
  s.hear('पैंट'); s.hear('शिट्की कोला है 46'); s.hear('गोला 44');
  assert.equal(s.m().hip, 44);
  assert.equal(s.m().neck, undefined);
});
test('preview tells the next read-back without changing anything', () => {
  const s = session();
  s.hear('छाती चौंतीस');
  const early = s.c.preview(s.d());
  assert.equal(early, s.pause());
  assert.equal(s.c.preview(s.d()), null);
});
test('live-run findings: “होगया”, “हो गया है” end the fitting; “डिलिवरी” sets the delivery', () => {
  for (const said of ['होगया', 'हो गया है', 'बस हो गया जी', 'ho gaya']) {
    const s = session(); s.hear('नाम प्रिया'); s.hear('छाती चौंतीस');
    assert.equal(s.hear(said).action, 'review', said);
  }
  const s = session();
  s.hear('शुक्रवार डिलिवरी, सिलाई 800, 200 एडवांस');
  assert.ok(s.d().delivery, 'delivery date set');
  assert.equal(s.d().price, 800);
  assert.equal(s.d().advance, 200);
});
test('live-run finding: “दो सौ एडवांस” heard as “दोस और एडवांस”', () => {
  const s = session();
  s.hear('शुक्रवार डिलिवरी सिलाई 800 दोस और एडवांस');
  assert.equal(s.d().price, 800);
  assert.equal(s.d().advance, 200);
});
test('long read-backs are split into sentences for speech; short lines stay whole', async () => {
  const { sentences } = await import('./speech.ts');
  assert.deepEqual(sentences('छाती 34। लिख दूँ?'), ['छाती 34। लिख दूँ?']);
  const long = 'प्रिया जी का ब्लाउज़: छाती साढ़े 34, कमर 28, कंधा साढ़े 14, लंबाई 15, बाजू 7। शुक्रवार, 4 दिसंबर को डिलीवरी, 800 रुपये, 200 एडवांस। सेव कर दूँ?';
  assert.deepEqual(sentences(long), ['प्रिया जी का ब्लाउज़: छाती साढ़े 34, कमर 28, कंधा साढ़े 14, लंबाई 15, बाजू 7।', 'शुक्रवार, 4 दिसंबर को डिलीवरी, 800 रुपये, 200 एडवांस।', 'सेव कर दूँ?']);
});

// The customer name: after tapping a garment she often never says it. Naap asks once, at the end.
for (const [answer, name] of [['प्रिया', 'प्रिया'], ['Priya', 'Priya'], ['प्रिया जी', 'प्रिया'], ['ye Priya ji ka hai', 'Priya'], ['नाम प्रिया', 'प्रिया'], ['सुनीता शर्मा', 'सुनीता शर्मा']] as const) {
  test(`“हो गया” with no name asks “किसका ऑर्डर है?”, and “${answer}” answers it`, () => {
    const s = session();
    s.hear('ब्लाउज़ छाती चौंतीस'); s.pause(); s.hear('हाँ');
    const ask = s.hear('हो गया');
    assert.equal(ask.say, 'किसका ऑर्डर है?');
    assert.equal(ask.action, undefined);
    assert.equal(s.pause(), null, 'no read-back talks over the question');
    const step = s.hear(answer);
    assert.equal(step.action, 'review');
    assert.equal(s.d().customerName, name);
    assert.equal(s.m().chest, 34);
  });
}

test('the name question is asked once: “रहने दो” or a second “हो गया” goes straight to review', () => {
  const s = session();
  s.hear('छाती चौंतीस'); s.hear('हो गया');
  assert.equal(s.hear('रहने दो').action, 'review');
  assert.equal(s.d().customerName, undefined);
  const t = session();
  t.hear('छाती चौंतीस'); t.hear('हो गया');
  assert.equal(t.hear('हो गया').action, 'review');
  const u = session();
  u.hear('छाती चौंतीस'); u.hear('हो गया'); u.hear('कमर अट्ठाईस');
  assert.equal(u.m().waist, 28, 'a measurement instead of a name is still written');
  assert.equal(u.hear('हो गया').action, 'review', 'and the question is not repeated');
});

test('a name already given, or nothing measured, never triggers the name question', () => {
  const s = session();
  s.hear('प्रिया का ब्लाउज़'); s.hear('छाती चौंतीस');
  assert.equal(s.hear('हो गया').action, 'review');
  const e = session();
  assert.equal(e.hear('हो गया').say, undefined);
});

test('a design note is kept whole, and “बिना बाजू” is a style, not a sleeve length to ask for', () => {
  const s = session();
  s.hear('ब्लाउज़');
  s.hear('डिज़ाइन बोट नेक पीछे डोरी');
  assert.equal(s.d().notes, 'बोट नेक पीछे डोरी');
  assert.equal(s.pause(), null, 'नेक inside a note does not start a “नेक कितना?” question');
  const t = session();
  t.hear('ब्लाउज़'); t.hear('डिज़ाइन बोट नेक पीछे डोरी कमर 30');
  assert.equal(t.d().notes, 'बोट नेक पीछे डोरी', 'डोरी is not “repaired” into मोरी by the value that belongs to कमर');
  assert.equal(t.m().waist, 30);
  const u = session();
  u.hear('ब्लाउज़'); u.hear('बिना बाजू');
  assert.equal(u.d().items[0].requirements?.sleeve, 'sleeveless');
  assert.equal(u.pause(), null, 'no “बाजू कितना?”');
});

test('recognizer noise is ignored, and is never taken as the customer name', () => {
  for (const noise of ['धन्यवाद', 'Thank you.', 'प्रस्तुति प्रस्तुति', 'झाल', 'पूछता है', 'शुक्रिया', 'हम्म']) {
    const s = session();
    s.hear('छाती चौंतीस'); s.hear('हो गया');
    const step = s.hear(noise);
    assert.equal(step.action, undefined, noise);
    assert.equal(s.d().customerName, undefined, noise);
    assert.equal(s.hear('प्रिया').action, 'review', 'the real answer still works after noise');
    assert.equal(s.d().customerName, 'प्रिया');
  }
  const t = session();
  t.hear('छाती चौंतीस'); t.hear('पैंतालीस पैंतालीस');
  assert.equal(t.m().chest, 34, 'a number said twice is not noise, but it needs a field, so nothing changes');
});

test('tapping “हो गया” with no name asks the same question once', () => {
  const s = session();
  s.hear('छाती चौंतीस');
  assert.equal(s.c.askName(s.d()), 'किसका ऑर्डर है?');
  assert.equal(s.c.askName(s.d()), null);
  assert.equal(s.hear('Sunita').action, 'review');
  assert.equal(s.d().customerName, 'Sunita');
});

// Shop talk during a fitting (voice-engine review, round 1): none of it may change the slip.
test('everyday shop talk never writes a measurement, a price, or a new name', () => {
  const talk = ['शादी पच्चीस तारीख को है', 'मेरी बेटी बीस साल की है', 'सीमा बारह बजे आएगी', 'सब्जी वाले को बीस रुपये दो',
    'ऊपर वाले कमरे में बीस लोग हैं', 'सोना पचास हजार का हो गया', 'बाहर तीस डिग्री है', 'मेरा बेटा बारह साल का है',
    'काले रंग की बीस साड़ियां', 'बेल्ट बत्तीस नंबर की है', 'घोड़ा गाड़ी पंद्रह मिनट में', 'बाजू वाली आंटी पांच बजे आएंगी',
    'मेरी सीट बारह नंबर है', 'गला खराब है दो दिन से', 'उसका नाम क्या है'];
  for (const t of talk) {
    const s = session();
    s.hear('नाम प्रिया'); s.hear('छाती चौंतीस'); s.pause(); s.hear('हाँ');
    s.hear(t);
    assert.deepEqual(s.m(), { chest: 34 }, t);
    assert.equal(s.d().price, undefined, t);
    assert.equal(s.d().customerName, 'प्रिया', t);
  }
});

test('“हो गया” inside a sentence and “नहीं” inside a sentence are talk, not replies', () => {
  for (const t of ['खाना हो गया', 'बस आ गई', 'बस करो', 'हो गया क्या']) {
    const s = session(); s.hear('नाम प्रिया'); s.hear('छाती चौंतीस');
    assert.equal(s.hear(t).action, undefined, t);
  }
  const s = session();
  s.hear('कंधा चौदह'); s.pause();
  s.hear('नहीं नहीं, आज नहीं आ पाएगी');
  assert.equal(s.m().shoulder, 14, 'phone talk with नहीं does not delete the value under read-back');
});

test('natural corrections keep the new value', () => {
  for (const t of ['नहीं नहीं, तीस', 'नहीं जी, तीस', 'गलत है, तीस', 'अरे नहीं, तीस']) {
    const s = session();
    s.hear('कमर अट्ठाईस'); s.pause();
    s.hear(t);
    assert.equal(s.m().waist, 30, t);
  }
});

test('compound names, Bengali digits, centimetres and relative changes', () => {
  const s = session();
  s.hear('बाजू साढ़े ग्यारह, बाजू की गोलाई साढ़े बारह');
  assert.deepEqual(s.m(), { sleeve_length: 11.5, sleeve_round: 12.5 });
  const b = session(); b.hear('বুক ৩৪'); assert.equal(b.m().chest, 34);
  const c = session(); c.hear('कमर 66 सेंटीमीटर'); assert.equal(c.m().waist, 26, '66 cm is stored as 26 inches');
  const r = session(); r.hear('लंबाई उनतालीस'); r.pause(); r.hear('हाँ');
  const step = r.hear('लंबाई एक इंच बढ़ा दो');
  assert.equal(r.m().length, 39, 'a change is not written as length 1');
  assert.equal(step.proposal?.change?.to, 40, 'with a value on the slip, it is proposed as 39 → 40');
  const none = session();
  assert.match(none.hear('लंबाई एक इंच बढ़ा दो').say ?? '', /पूरा नाप/, 'with nothing to change from, ask for the full value');
  assert.deepEqual(none.m(), {});
  // On a value already on the slip, a change by an amount becomes a proposal (from → to), and nothing is written yet.
  const p = session(); p.hear('बाजू पंद्रह'); p.pause(); p.hear('हाँ');
  const shorter = p.hear('बाजू दो इंच छोटी करनी है');
  assert.deepEqual(shorter.proposal?.change, { item: 0, key: 'sleeve_length', from: 15, to: 13 });
  assert.equal(p.m().sleeve_length, 15, 'not applied until she taps');
  const looser = session(); looser.hear('कमर अट्ठाईस'); looser.pause(); looser.hear('हाँ');
  assert.equal(looser.hear('कमर आधा इंच ढीली रखना').proposal?.change?.to, 28.5);
  const high = session(); high.hear('आगे गला सात'); high.pause(); high.hear('हाँ');
  assert.equal(high.hear('आगे गला एक इंच ऊंचा').proposal, undefined, '“higher neck” is ambiguous: ask for the full value');
});

test('Naap’s own voice heard back by the mic does not answer its question; a short real “सही है” still does', () => {
  const s = session();
  s.hear('छाती चौंतीस'); s.c.lastSaid = s.pause()!;
  s.hear('छाती 34 लिख दूं');                 // echo of “छाती 34। लिख दूँ?”
  assert.equal(s.c.asked?.length, 1, 'the echo did not approve');
  assert.deepEqual(s.hear('सही है').confirmed, ['0.chest']);
  const n = session();
  n.hear('छाती चौंतीस'); const q = n.hear('हो गया').say!; n.c.lastSaid = q;
  n.hear('किसका ऑर्डर है');
  assert.equal(n.d().customerName, undefined);
  assert.equal(n.hear('प्रिया').action, 'review');
});

test('stress-set chatter (8 Dec): promises, other prices and requests stay off the slip', () => {
  for (const line of ['कल तक बता दूंगी', 'पेट्रोल का रेट सौ रुपये हो गया', 'डिजाइन वाली किताब दिखाओ', 'शादी पच्चीस दिसंबर को है', 'पांच बाजे आएगी']) {
    const s = session();
    s.hear('छाती चौंतीस');
    const before = structuredClone(s.d());
    s.hear(line);
    assert.deepEqual(s.d(), before, line);
  }
});

test('real price and delivery talk still lands', () => {
  const s = session();
  s.hear('टोटल पांच सौ हो गया');
  assert.equal(s.d().price, 500);
  s.hear('ब्लाउज़ कल तक चाहिए');
  assert.ok(s.d().delivery);
  s.hear('डिज़ाइन पीछे डोरी लगा दो');
  assert.match(s.d().notes ?? '', /डोरी/);
});

test('centimetres are written in inches, and Naap says it converted', () => {
  const s = session();
  s.hear('कमर 66 सेंटीमीटर');
  assert.equal(s.m().waist, 26);
  assert.ok(s.said.includes('सेंटीमीटर को इंच में बदलकर लिखा'));
});

test('compound names land in the right box', () => {
  const cases: [string, string, number][] = [['बाजू का घेरा बारह', 'sleeve_round', 12], ['बाजू की मोहरी दस', 'sleeve_round', 10],
    ['पीछे गले की गहराई आठ', 'neck_back', 8], ['आगे गले की गहराई सात', 'neck_front', 7]];
  for (const [line, key, v] of cases) { const s = session(); s.hear(line); assert.equal(s.m()[key], v, line); }
});

test('asking about deliveries never sets this order’s delivery date', () => {
  for (const line of ['आज किसकी डिलीवरी है', 'डिलीवरी कब है', 'whose delivery is today']) {
    const s = session(); s.hear('छाती चौंतीस');
    s.hear(line);
    assert.equal(s.d().delivery, undefined, line);
  }
  const s = session(); s.hear('ब्लाउज़ परसों तक चाहिए'); assert.ok(s.d().delivery, 'a real delivery still lands');
});

test('a question is never a decision: the sleeve stays elbow, and the question is offered as a proposal', () => {
  const s = session();
  s.hear('kurti full sleeves'); s.hear('elbow sleeves');
  for (const q of ['would full sleeves cost more?', 'क्या फुल बाजू में ज़्यादा पैसे लगेंगे', 'पूरी बाजू करें क्या']) {
    const step = s.hear(q);
    assert.equal(s.d().items[0].requirements?.sleeve, 'elbow', q);
    assert.ok(step.proposal, 'offered as a one-tap proposal: ' + q);
  }
  for (const q of ['should we make the waist 30?', 'कमर तीस कर दें क्या']) { s.hear(q); assert.equal(s.m().waist, undefined, q); }
});

test('tapping the proposal applies it the normal way', () => {
  const s = session();
  s.hear('chest 34');
  const step = s.hear('should we make the waist 30?');
  const applied = s.c.acceptProposal(s.d(), step.proposal!, 'listening');
  assert.equal(applied.draft.items[0].measurements.waist, 30);
});

test('a rising “छाती चौंतीस?” is still a value, and polite commands still write', () => {
  const s = session();
  s.hear('छाती चौंतीस?'); assert.equal(s.m().chest, 34);
  s.hear('कमर तीस लिख दो ना'); assert.equal(s.m().waist, 30);
  s.hear('पांच सौ लगेगा सिलाई'); assert.equal(s.d().price, 500);
});

test('a pocket request is kept in her words, not lost', () => {
  const s = session();
  s.hear('kurti'); s.hear('one left pocket for my phone');
  assert.match(s.d().items[0].requirements?.instructions ?? '', /left pocket for my phone/);
});

test('a suggestion she said yes to is not read back again: Naap says it is done', () => {
  const s = session();
  s.hear('ब्लाउज़');
  const fit = { intent: 'order' as const, items: [{ garment: 'blouse', measurements: { chest: 34.5, waist: 28.5, shoulder: 14.25 } }], removals: [], warnings: [] };
  s.c.suggestWork(s.d(), fit, 'पिछला नाप · #1');
  assert.match(s.c.prompt(s.d()) ?? '', /यही लगाएँ\?$/, 'the suggestion is asked first');
  const yes = s.hear('हाँ');
  assert.equal(s.m().chest, 34.5); assert.equal(s.m().shoulder, 14.25);
  assert.equal(yes.say, 'हो गया। 3 नाप लिख दिए।');
  assert.equal(s.c.prompt(s.d()), null, 'no second read-back of the same values');
  // One value, as after "neeche se ek inch kam": the new value is said back once.
  s.hear('लंबाई 40'); s.c.prompt(s.d()); s.hear('हाँ');
  const change = s.hear('लंबाई 1 इंच कम');
  assert.ok(change.proposal?.change, 'a change by an amount is a proposal');
  s.c.prompt(s.d());
  assert.equal(s.hear('हाँ').say, 'हो गया, लंबाई अब 39।');
  assert.equal(s.m().length, 39);
});
