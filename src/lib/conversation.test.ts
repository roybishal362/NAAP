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
  s.hear('छाती चौंतीस'); s.pause();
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
    const s = session(); s.hear('छाती चौंतीस');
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
