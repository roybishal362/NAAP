import { test } from 'node:test';
import assert from 'node:assert/strict';
import { repairTranscript, skeleton } from './asrFix.ts';
import { fittingPhrase } from './dictation.ts';
import { normalize } from './parse.ts';
import { WORDS } from './numbers.ts';

const value = (text: string, field?: string) => {
  const r = fittingPhrase(text, { item: 0 }, true);
  const m = r.result.items[0]?.measurements ?? {};
  return field ? (m as Record<string, number>)[field] : m;
};

test('recognizer spellings of numbers and fractions reach the right value', () => {
  assert.equal(value('कमर उन्नतीस', 'waist'), 29);
  assert.equal(value('हिप तैतालीस', 'hip'), 43);
  assert.equal(value('हिप सवा बतीस', 'hip'), 32.25);
  assert.equal(value('कंधा पोनी चौदह', 'shoulder'), 13.75);
  assert.equal(value('कंधा पौनी चौदह', 'shoulder'), 13.75);
  assert.equal(value('लेंथ सारहे इकत्तीस', 'length'), 31.5);
  assert.equal(value('बॉटम का नाप साढ़ी दस', 'bottom'), 10.5);
  assert.equal(value('आगे गला साड़े नौ', 'neck_front'), 9.5);
  assert.equal(value('बाजू अट्ठारह', 'sleeve_length'), 18);
  assert.equal(value('मुड्ढा उन्तालीस', 'armhole'), 39);
});

test('recognizer spellings and glued words of measurement names', () => {
  assert.equal(value('हिपसाढ़े छत्तीस', 'hip'), 36.5);
  assert.equal(value('हिप्सवा उन्तालीस', 'hip'), 39.25);
  assert.equal(value('बैकनेक साढ़े दस', 'neck_back'), 10.5);
  assert.equal(value('परंटनेक सात', 'neck_front'), 7);
  assert.equal(value('लेथ पंद्रह', 'length'), 15);
  assert.equal(value('जांग सवा अठारह', 'thigh'), 18.25);
  assert.equal(value('आरम्होल का नाप साढ़े उन्नीस', 'armhole'), 19.5);
  assert.equal(value('मुर्ढा का नाम साढ़े उन्नीस', 'armhole'), 19.5);
  assert.equal(value('बेस्ट सवा तेईस', 'waist'), 23.25);
});

test('known mishearings are repaired only directly before a value', () => {
  assert.equal(value('आज तीन इक्कीस', 'sleeve_length'), 21);
  assert.equal(value('आज तीन साढ़े अठारह', 'sleeve_length'), 18.5);
  assert.equal(value('ढाई उन्नीस', 'thigh'), 19);
  assert.equal(value('फ्रंट नेक पानी', 'neck_front'), 5);
  assert.equal(repairTranscript('आज तीन बजे आना'), normalize('आज तीन बजे आना'));
  assert.equal(repairTranscript('ढाई सौ रुपये'), normalize('ढाई सौ रुपये'));
  assert.equal(repairTranscript('पानी पिला दो'), normalize('पानी पिला दो'));
});

test('a correction with a misspelled fraction lands on the new value', () => {
  assert.equal(value('कंधा साढ़े चौदह नहीं साड़े सोलह', 'shoulder'), 16.5);
  assert.equal(value('कंधा साढ़े चौदह नहींः साड़े सोलह', 'shoulder'), 16.5);
});

test('number skeletons never merge two different values', () => {
  const seen = new Map<string, number>();
  for (const [w, v] of Object.entries(WORDS)) {
    if (!/[ऀ-ॿ]/u.test(w)) continue;
    const k = skeleton(w);
    if (seen.has(k)) assert.equal(seen.get(k), v, `${w} collides at ${k}`);
    seen.set(k, v);
  }
});

// Everyday words and shop chatter must pass through untouched: the layer may only touch tailoring vocabulary.
const CHATTER = [
  'दीदी चाय लोगी', 'अरे बेटा दरवाज़ा बंद कर दो', 'हाँ हाँ अभी आती हूँ', 'मशीन का धागा टूट गया', 'कल आना शाम को',
  'तेरा फोन बज रहा है', 'उसके साथ बाज़ार गई थी', 'सारी साड़ियाँ धो दी', 'कमरा साफ कर दो', 'सब ठीक है ना',
  'पानी पिला दो जरा', 'आज बहुत गर्मी है', 'बच्चे स्कूल गए', 'खाना बन गया क्या', 'मेरी बात सुनो',
  'तुम कहाँ हो', 'वो लोग आ गए', 'पैसे बाद में देना', 'बिल बना दो', 'रंग अच्छा है', 'कपड़ा कितने का है',
  'नो नो रहने दो', 'ताई जी आई हैं', 'बार बार मत बोलो', 'दास जी का ऑर्डर', 'बेस्ट क्वालिटी का कपड़ा',
  'जल्दी करो भाई', 'सुई कहाँ रखी', 'कैंची दे दो', 'बटन लगा देना', 'जेब भी चाहिए', 'चलो ठीक है',
  'अच्छा सुनो', 'मैं देखती हूँ', 'टीवी बंद करो', 'दूध ले आना', 'गाड़ी बाहर खड़ी है', 'मम्मी बुला रही हैं',
  'सेठ जी नमस्ते', 'बहन जी बैठिए', 'थोड़ा रुको', 'लाइट चली गई', 'पंखा चला दो', 'बारिश हो रही है',
];
test('everyday conversation is left unchanged', () => {
  for (const s of CHATTER) assert.equal(repairTranscript(s), normalize(s), s);
});
test('everyday conversation never produces a measurement', () => {
  for (const s of CHATTER) assert.deepEqual(value(s), {}, s);
});

test('session findings: साड़ी before a number, broken number after साढ़े, मुड हां, साथ after a field', () => {
  assert.equal(value('कंधा साड़ी चौदह', 'shoulder'), 14.5);
  assert.equal(value('बाजू साढ़े ग्आरह', 'sleeve_length'), 11.5);
  assert.equal(value('बाजू ग्यारह नहीं साढ़े ग्आरह', 'sleeve_length'), 11.5);
  assert.equal(value('मुड हां सोलह', 'armhole'), 16);
  assert.equal(value('आगे गला साथ', 'neck_front'), 7);
  assert.equal(repairTranscript('साड़ी बहुत सुंदर है'), normalize('साड़ी बहुत सुंदर है'));
  assert.equal(repairTranscript('उसके साथ आई'), normalize('उसके साथ आई'));
});

test('a slightly broken number right after a measurement name at the end of a phrase', () => {
  assert.equal(value('मुड्ढा सतरय', 'armhole'), 17);
  assert.equal(value('मुड्ढा सोलाई', 'armhole'), 16);
  assert.deepEqual(value('कमर कसाई'), {});
});

test('live-run findings: a number split in two words, after a misheard measurement word', () => {
  assert.equal(value('बाजो ग्या रहा', 'sleeve_length'), 11);
  assert.equal(value('बाजू ग्या रहा', 'sleeve_length'), 11);
  assert.equal(repairTranscript('वो चला गया रहा'), normalize('वो चला गया रहा'), 'ordinary talk is not merged');
});
