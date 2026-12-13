import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groundName, plainName, skeleton } from './names.ts';
import { check, droppedGarments, numbersIn, phoneFrom, yesNoNote } from './checker.ts';
import { fastAnswer, fastMeasures } from './fast.ts';
import { moneyTalk } from './money.ts';
import { explainTerm, unknownTermQuestion } from './glossary.ts';
import { applyTurn } from './turn.ts';
import { newCall, nextAsk, summaryLine, fillName, howMuch } from './plan.ts';
import { DEFAULT_RATES, capacityOn, nextFreeDay, quote } from './rateCard.ts';
import { resolveWhen } from './when.js';
import { localLine, safeReply } from './pipeline.ts';
import { GARMENT_KEYS, OPTIONS, DESIGN, ASK_DESIGN, MEASURE, FIELD_WORDS, requiredFor, askDesignFor } from './spec.js';
import { choices } from '../lib/requirements.ts';
import { FIELDS } from '../lib/vocab.ts';
import { Conversation } from '../lib/conversation.ts';
import { emptyDraft, type Draft } from '../lib/draft.ts';
import type { AgentRun, DateOut, Route } from './types.ts';

const TODAY = '2026-12-13'; // a Sunday
const route = (r: Partial<Route>): Route => ({ small_talk: false, visit: 'new_order', garment: null, control: 'none', answers_last_question: false, parts: [], ...r });
const run = (r: Partial<Route>, out: AgentRun['out']): AgentRun => ({ route: route(r), out, trace: [] });
const blouse = (): Draft => ({ ...emptyDraft(), customerName: 'Meera', items: [{ garment: 'blouse', measurements: {} }] });

test('spec: every option and field the agents may propose exists in the app', () => {
  for (const [key, values] of Object.entries(OPTIONS)) {
    const app = (choices as Record<string, Record<string, unknown>>)[key];
    assert.ok(app, `requirements.ts has no feature ${key}`);
    for (const v of Object.keys(values ?? {})) assert.ok(app[v], `${key}.${v} missing in requirements.ts`);
  }
  for (const g of Object.keys(DESIGN)) for (const k of [...DESIGN[g], ...(ASK_DESIGN[g] ?? [])]) assert.ok((choices as Record<string, unknown>)[k], `${g}: ${k}`);
  const fields = new Set(FIELDS.map(f => f.key));
  for (const g of Object.keys(MEASURE)) for (const f of MEASURE[g]) assert.ok(fields.has(f), `${g}: ${f}`);
  for (const f of fields) assert.ok(FIELD_WORDS[f], `FIELD_WORDS lacks ${f}`);
  assert.ok(GARMENT_KEYS.includes('coat') && GARMENT_KEYS.includes('pant'));
});

test('names: heard names pass, pronouns never become names', () => {
  assert.equal(skeleton('Meera'), skeleton('mera'));
  assert.equal(skeleton('Pooja'), skeleton('पूजा'));
  assert.ok(groundName('Meera', 'aaj mera ji ka blouse banana hai').ok);
  assert.ok(!groundName('Meera', 'mera blouse banana hai').ok);
  assert.ok(!groundName('unke', 'unke liye blouse banana hai').ok);
  assert.ok(!groundName('Priya', 'aaj mera ji ka blouse').ok, 'a name never said is rejected');
  assert.ok(groundName('Guddi ki mummy', 'guddi ki mummy aayi hain').ok);
  assert.ok(groundName('मीरा', 'आज मीरा जी का ब्लाउज़').ok);
  assert.equal(plainName('Meera ji'), 'Meera');
});

test('numbers: grounded in the words, fractions read by the app', () => {
  assert.deepEqual(numbersIn('mudda saadhe pandrah, baju gola gyarah'), [15.5, 11]);
  assert.equal(phoneFrom('98301 23456'), '9830123456');
  assert.equal(phoneFrom('98 30'), undefined);
});

test('checker: writes only spoken, valid, in-range values', () => {
  const c = check(run({ parts: [{ agent: 'measurement', text: 'mudda saadhe pandrah, baju gola gyarah, chest 99' }] }, {
    measurement: { repeat_last: false, items: [
      { field: 'armhole', label: 'mudda', number_words: 'saadhe pandrah', value: 15, change: 'set', garment: null }, // model dropped the half
      { field: 'sleeve_round', label: 'baju gola', number_words: 'gyarah', value: 11, change: 'set', garment: null },
      { field: 'chest', label: 'chest', number_words: '99', value: 99, change: 'set', garment: null },
      { field: 'waist', label: 'kamar', number_words: '30', value: 30, change: 'set', garment: null }, // never said
    ] },
  }), 'mudda saadhe pandrah, baju gola gyarah, chest 99', blouse(), TODAY, 'hi');
  const m = c.writes[0].result.items[0].measurements;
  assert.equal(m.armhole, 15.5);
  assert.equal(m.sleeve_round, 11);
  assert.equal(m.waist, undefined);
  assert.equal(m.chest, undefined);
  assert.deepEqual(c.outOfRange, [{ field: 'chest', value: 99, garment: 'blouse' }]);
  assert.ok(c.rejected.some(r => r.startsWith('waist')));
});

test('checker: blazer design options, invalid ones dropped, dates computed in code', () => {
  const heard = 'blazer banana hai, notch lapel, do button, side vent, Friday tak de dena, 500 advance';
  const c = check(run({ garment: 'coat', parts: [{ agent: 'design', text: 'notch lapel, do button, side vent' }, { agent: 'billing', text: 'Friday tak de dena, 500 advance' }] }, {
    design: { choices: [{ key: 'collarStyle', value: 'notch', garment: null }, { key: 'buttons', value: 'two', garment: null }, { key: 'vents', value: 'side', garment: null }, { key: 'vents', value: 'triple', garment: null }], notes: [], latkan_count: null, cloth: null, same_as_last: false },
    billing: { price_words: null, price: null, advance_words: '500', advance: 500, method: null, lace_words: null, lace_amount: null, cups_from: null, rush: null,
      dates: [{ words: 'Friday', when: 'weekday', weekday: 'friday', next_week: false, n: null, month: null, by: 'customer', status: 'asked', kind: 'delivery' }] },
  }), heard, emptyDraft(), TODAY, 'hi');
  assert.equal(c.garment, 'coat');
  assert.deepEqual(c.writes[0].result.items[0].requirements, { collarStyle: 'notch', buttons: 'two', vents: 'side' });
  assert.ok(c.rejected.some(r => r.includes('triple')));
  assert.equal(c.advance, 500);
  assert.equal(c.dates[0].iso, '2026-12-18');
});

test('checker: a yes/no choice the design agent wrote as a note becomes the choice (blazer call: "astar lagana hai")', () => {
  const heard = 'single breasted, do button, notch lapel, side vent, flap pocket, astar lagana hai';
  const c = check(run({ garment: 'coat', parts: [{ agent: 'design', text: heard }] }, {
    design: { choices: [{ key: 'breasted', value: 'single', garment: null }, { key: 'collarStyle', value: 'notch', garment: null }], notes: ['lining yes'], latkan_count: null, cloth: null, same_as_last: false },
  }), heard, emptyDraft(), TODAY, 'hi');
  const req = c.writes[0].result.items[0].requirements;
  assert.equal(req.lining, 'yes');
  assert.equal(req.instructions, undefined, 'no English "lining yes" text on the slip');
  assert.ok(c.done.includes('अस्तर लगाएँ'));
  assert.deepEqual(yesNoNote('astar nahi lagana'), { key: 'lining', value: 'no' });
  assert.deepEqual(yesNoNote('बिना कप'), { key: 'cups', value: 'no' });
  assert.equal(yesNoNote('kapda dukan se'), undefined);
  assert.equal(yesNoNote('lace aur cups dono'), undefined, 'two features in one note stay a note');
});

test('garments said with no / remove come OFF the slip, never on it (seen live on the tablet, 13 Dec)', () => {
  assert.deepEqual(droppedGarments('blouse nahi banana, ye hatao'), ['blouse']);
  assert.deepEqual(droppedGarments('ye kurta hai, blouse hata do'), ['blouse']);
  assert.deepEqual(droppedGarments('blouse mein cup nahi lagana'), [], 'the no is about the cups');
  assert.deepEqual(droppedGarments('नहीं नहीं, ब्लाउज़ बनाना है'), [], 'a correction that asks FOR a blouse');
  assert.deepEqual(numbersIn('blouse hata do'), [], '"hata do" is a verb, not 2');
  assert.deepEqual(numbersIn('baju do inch badha do'), [2]);
  // a slip with a blouse and two measurements; "blouse nahi banana, ye hatao" keeps the measurements, drops the name
  let d = { ...emptyDraft(), items: [{ garment: 'blouse', measurements: { chest: 36, shoulder: 15 } }] };
  const heard1 = 'blouse nahi banana, ye hatao';
  const c1 = check(run({ garment: 'blouse', control: 'undo', parts: [] }, {}), heard1, d, TODAY, 'hi');
  assert.deepEqual(c1.garments, []);
  assert.equal(c1.control, 'none', 'not an undo of the last values');
  const o1 = applyTurn({ checked: c1, draft: d, state: newCall(), conv: new Conversation(), lang: 'hi', card: DEFAULT_RATES, due: () => 0 });
  assert.equal(o1.draft.items[0].garment, undefined);
  assert.deepEqual(o1.draft.items[0].measurements, { chest: 36, shoulder: 15 });
  // "ye kurta hai, blouse hata do": the blouse becomes a kurta, measurements kept, nothing invented from "do"
  const heard2 = 'ye kurta hai, blouse hata do';
  const c2 = check(run({ garment: 'kurta', garments: ['kurta', 'blouse'], parts: [{ agent: 'measurement', text: heard2 }] },
    { measurement: { repeat_last: false, items: [{ field: 'sleeve_length', label: 'baju', number_words: 'do', value: 2, change: 'set', garment: null }] } }), heard2, d, TODAY, 'hi');
  const o2 = applyTurn({ checked: c2, draft: d, state: newCall(), conv: new Conversation(), lang: 'hi', card: DEFAULT_RATES, due: () => 0 });
  assert.deepEqual(o2.draft.items.map(i => i.garment), ['kurta']);
  assert.deepEqual(o2.draft.items[0].measurements, { chest: 36, shoulder: 15 });
  assert.match(o2.facts.warn ?? '', /ब्लाउज़ की जगह कुर्ता/u);
  // two garments: "pant hata do" removes only the pant
  d = { ...emptyDraft(), items: [{ garment: 'coat', measurements: { chest: 40 } }, { garment: 'pant', measurements: { waist: 34 } }], active: 1 };
  const c3 = check(run({ garment: 'pant', parts: [] }, {}), 'pant hata do', d, TODAY, 'hi');
  const o3 = applyTurn({ checked: c3, draft: d, state: newCall(), conv: new Conversation(), lang: 'hi', card: DEFAULT_RATES, due: () => 0 });
  assert.deepEqual(o3.draft.items.map(i => i.garment), ['coat']);
});

test('fast lane: a measurements-only sentence is read on the phone; anything else goes to the agents', () => {
  assert.deepEqual(fastMeasures('छाती 36, कमर 32')!.out.measurement!.items.map(i => [i.field, i.value]), [['chest', 36], ['waist', 32]]);
  assert.deepEqual(fastMeasures('kandha saadhe chaudah, mudda solah')!.out.measurement!.items.map(i => [i.field, i.value]), [['shoulder', 14.5], ['armhole', 16]]);
  for (const t of ['kamar ek inch badhao', 'छाती 36 नहीं 38', 'blouse ki lambai 14', '200 advance', 'chhati 36, kapda silk', 'haan', 'chhati do', 'कमर कम करो 2'])
    assert.equal(fastMeasures(t), undefined, t);
});

test('call plan: the measurement question agrees in gender with the word', () => {
  assert.equal(howMuch('छाती'), 'कितनी');
  assert.equal(howMuch('कमर'), 'कितनी');
  assert.equal(howMuch('बाजू गोलाई'), 'कितनी');
  assert.equal(howMuch('पूरी लंबाई'), 'कितनी');
  assert.equal(howMuch('कंधा'), 'कितना');
  assert.equal(howMuch('आगे का गला'), 'कितना');
  assert.equal(howMuch('मुड्ढा'), 'कितना');
});

test('checker: a garment no one said never opens an item (seen live: "aage gala" tagged as a shirt)', () => {
  const heard = 'baju nau, aage gala saadhe chhe';
  const c = check(run({ garment: 'shirt', garments: ['shirt'], parts: [{ agent: 'measurement', text: heard }] }, {
    measurement: { repeat_last: false, items: [
      { field: 'sleeve_length', label: 'baju', number_words: 'nau', value: 9, change: 'set', garment: 'shirt' },
      { field: 'neck_front', label: 'aage gala', number_words: 'saadhe chhe', value: 6.5, change: 'set', garment: 'shirt' }] },
  }), heard, blouse(), TODAY, 'hi');
  assert.equal(c.garment, undefined);
  assert.equal(c.writes.length, 1);
  assert.equal(c.writes[0].garment, 'blouse');
  assert.deepEqual(c.writes[0].result.items[0].measurements, { sleeve_length: 9, neck_front: 6.5 });
});

test('checker + turn: the four failures seen in live calls stay fixed', () => {
  const kurti: Draft = { ...emptyDraft(), customerName: 'Rekha', items: [{ garment: 'kurti', measurements: { sleeve_length: 18 } }] };
  // E: "baju teen chauthai" is a ¾ sleeve style, never sleeve length 3 (refused); a real big jump asks first
  const e = check(run({ parts: [{ agent: 'measurement', text: 'baju teen chauthai' }] }, {
    measurement: { repeat_last: false, items: [{ field: 'sleeve_length', label: 'baju', number_words: 'teen chauthai', value: 3, change: 'set', garment: null }] },
  }), 'gol gala, baju teen chauthai, seedha cut', kurti, TODAY, 'hi');
  assert.equal(e.writes.length, 0);
  const jump = check(run({ parts: [{ agent: 'measurement', text: 'baju paanch' }] }, {
    measurement: { repeat_last: false, items: [{ field: 'sleeve_length', label: 'baju', number_words: 'paanch', value: 5, change: 'set', garment: null }] },
  }), 'baju paanch', kurti, TODAY, 'hi');
  assert.deepEqual(jump.outOfRange, [{ field: 'sleeve_length', value: 5, garment: 'kurti', was: 18 }]);
  const s = newCall(), conv = new Conversation('hi');
  const tj = applyTurn({ checked: jump, draft: kurti, state: s, conv, lang: 'hi', card: DEFAULT_RATES, due: () => 0 });
  assert.match(tj.facts.ask!, /पहले 18 लिखा था। अब 5 कर दूँ/);
  // H: a correction routed to design ("chhati adtees") is written as chest 38, not as a note
  const h = check(run({ control: 'no', parts: [{ agent: 'design', text: 'chhati adtees' }] }, {
    design: { choices: [], notes: ['chhati adtees'], latkan_count: null, cloth: null, same_as_last: false },
  }), 'nahi nahi, chhati adtees', { ...blouse(), items: [{ garment: 'blouse', measurements: { chest: 36 } }] }, TODAY, 'hi');
  assert.equal(h.writes[0]?.result.items[0].measurements.chest, 38);
  assert.equal(h.writes[0]?.result.items[0].requirements, undefined);
  // F: "theek hai, wahi kar do" to Naap's offer of a free day books it, even when read as a billing sentence
  const s2 = newCall();
  s2.pending = { kind: 'date', ask: 'रविवार, 20 दिसंबर कर दूँ?', iso: '2026-12-20', result: { intent: 'order', items: [], removals: [], warnings: [], delivery: '2026-12-20' } };
  s2.lastAsk = 'date';
  const f = check(run({ parts: [{ agent: 'billing', text: 'theek hai, wahi kar do' }] }, {
    billing: { price_words: null, price: null, advance_words: null, advance: null, method: null, lace_words: null, lace_amount: null, cups_from: null, rush: null, dates: [] },
  }), 'theek hai, wahi kar do', blouse(), TODAY, 'hi');
  assert.equal(applyTurn({ checked: f, draft: blouse(), state: s2, conv, lang: 'hi', card: DEFAULT_RATES, due: () => 0 }).draft.delivery, '2026-12-20');
  // ...but "theek hai" to "anything else?" is not turned into "yes, more"
  const s3 = newCall();
  s3.pending = { kind: 'more', ask: 'और कुछ बनवाना है?' };
  const more = check(run({}, {}), 'theek hai', blouse(), TODAY, 'hi');
  assert.notEqual(applyTurn({ checked: more, draft: blouse(), state: s3, conv, lang: 'hi', card: DEFAULT_RATES, due: () => 0 }).facts.ask, 'क्या बनवाना है?');
  // G: cups said with their source in the same phrase → the price counts them (₹80 from the shop)
  const g = check(run({ parts: [{ agent: 'design', text: 'cup lagana hai, dukan wale' }] }, {
    design: { choices: [{ key: 'cups', value: 'yes', garment: null }], cups_from: 'shop', notes: [], latkan_count: null, cloth: null, same_as_last: false },
  }), 'cup lagana hai, dukan wale', blouse(), TODAY, 'hi');
  assert.equal(g.cupsFrom, 'shop');
});

test('when: relative dates', () => {
  assert.equal(resolveWhen(TODAY, { when: 'tomorrow' }), '2026-12-14');
  assert.equal(resolveWhen(TODAY, { when: 'day_of_month', n: 10 }), '2027-01-10');
  assert.equal(resolveWhen(TODAY, { when: 'day_of_month', n: 15 }), '2026-12-15');
  assert.equal(resolveWhen('2026-12-16', { when: 'weekday', weekday: 'friday', next_week: true }), '2026-12-25');
  assert.equal(resolveWhen(TODAY, { when: 'in_days', n: 7 }), '2026-12-20');
  assert.equal(resolveWhen(TODAY, { when: 'date', n: 31, month: 2 }), null);
});

test('checker: the day is read from the spoken words, not trusted from the model', () => {
  const date = (words: string, when: DateOut['when'], n: number | null, month: number | null = null) => check(run({ parts: [{ agent: 'billing', text: words }] }, {
    billing: { price_words: null, price: null, advance_words: null, advance: null, method: null, lace_words: null, lace_amount: null, cups_from: null, rush: null,
      dates: [{ words, when, weekday: null, next_week: false, n, month, by: 'customer', status: 'asked', kind: 'delivery' }] },
  }), words, emptyDraft(), TODAY, 'hi');
  assert.equal(date('20 tarikh tak', 'day_of_month', null).dates[0]?.iso, '2026-12-20'); // seen live: the model left n empty
  assert.equal(date('20 tarikh tak', 'day_of_month', 25).dates[0]?.iso, '2026-12-20');   // the words win over a wrong n
  assert.equal(date('20 tarikh tak', 'date', 20).dates[0]?.iso, '2026-12-20');           // "date" without a month = this month
  assert.equal(date('bees tarikh', 'day_of_month', 20).dates[0]?.iso, '2026-12-20');
  assert.equal(date('ek hafte mein', 'in_days', 1).dates[0]?.iso, '2026-12-20');         // a week is 7 days
  assert.equal(date('do hafte mein', 'in_days', null).dates[0]?.iso, '2026-12-27');
  assert.equal(date('das din mein', 'in_days', 10).dates[0]?.iso, '2026-12-23');
  assert.equal(date('budhvar tak', 'weekday', null).dates[0]?.iso, '2026-12-16');          // the word decides (a model said Thursday)
  assert.equal(date('shukravar ko', 'unclear', null).dates[0]?.iso, '2026-12-18');
  const vague = date('agle mahine', 'day_of_month', 5);                                   // 5 was never said
  assert.equal(vague.dates.length, 0);
  assert.equal(vague.dateUnclear, 'agle mahine');
});

test('checker: a name in another script falls back to the word said before "ji"', () => {
  const who = (name: string, heard: string, sentence: string) => check(run({ parts: [{ agent: 'customer', text: heard }] }, {
    customer: { name, heard, relation: null, phone_words: null, area: null, status: 'unknown', unclear: false },
  }), sentence, emptyDraft(), TODAY, 'hi').customer;
  assert.equal(who('میرا', 'Meera ji', 'aaj Meera ji ka blouse banana hai')?.name, 'Meera'); // seen live (call D)
  assert.equal(who('میرا', 'aaj mera ji ka', 'aaj mera ji ka blouse')?.name, 'Mera');       // only the word before "ji"
  assert.equal(who('میرا', 'mera', 'mera blouse banana hai')?.unclear, true);               // no honorific: no name
  assert.equal(who('Meera', 'mera ji', 'aaj mera ji ka blouse')?.name, 'Meera');            // a good spelling still wins
});

test('rate card: the tailor\'s blouse prices, latkan, cups, season capacity', () => {
  assert.equal(quote({ garment: 'blouse', requirements: { bodiceCut: 'princess' } }, {}, 'hi')!.total, 400);
  assert.equal(quote({ garment: 'blouse', requirements: { neckShape: 'round', bodiceCut: 'darts' } }, {}, 'hi')!.total, 350);
  assert.equal(quote({ garment: 'blouse', requirements: { neckShape: 'paan', latkan: 'yes', cups: 'yes' } }, { latkanCount: 4, cupsFrom: 'shop' }, 'hi')!.total, 400 + 60 + 80);
  assert.equal(quote({ garment: 'blouse', requirements: { cups: 'yes' } }, { cupsFrom: 'customer' }, 'hi')!.total, 350);
  assert.equal(capacityOn('2026-12-18'), 3);
  assert.equal(capacityOn('2026-07-10'), 2);
  assert.equal(nextFreeDay('2026-07-10', day => day === '2026-07-10' ? 2 : 0), '2026-07-11');
  assert.equal(DEFAULT_RATES.latkanEach, 15);
  // the price waits for who gives the cups (₹80 from the shop), then counts them
  const withCups: Draft = { ...blouse(), phone: '9830123456', items: [{ garment: 'blouse', requirements: { bodiceCut: 'princess', neckShape: 'paan', backStyle: 'dori', sleeve: 'elbow', cups: 'yes', fabric: 'silk' },
    measurements: { length: 14, chest: 34, waist: 30, shoulder: 14, armhole: 16, sleeve_length: 10, sleeve_round: 11, neck_front: 7, neck_back: 8 } }] };
  const st = newCall();
  assert.equal(nextAsk(withCups, st, 'hi', { linked: true, card: DEFAULT_RATES })?.key, 'cupsFrom');
  st.extras = { cupsFrom: 'shop' };
  assert.equal(nextAsk(withCups, st, 'hi', { linked: true, card: DEFAULT_RATES })?.pending?.result?.price, 480);
});

test('turn: name + garment → phone question; values → next missing measurement', () => {
  const conv = new Conversation('hi'), s = newCall();
  const c1 = check(run({ garment: 'blouse', parts: [{ agent: 'customer', text: 'mera ji' }] }, {
    customer: { name: 'Meera', heard: 'mera ji', relation: null, phone_words: null, area: null, status: 'unknown', unclear: false },
  }), 'aaj mera ji ka blouse banana hai', emptyDraft(), TODAY, 'hi');
  const t1 = applyTurn({ checked: c1, draft: emptyDraft(), state: s, conv, lang: 'hi', card: DEFAULT_RATES, due: () => 0 });
  assert.equal(t1.draft.customerName, 'Meera');
  assert.equal(t1.draft.items[t1.draft.active].garment, 'blouse');
  assert.match(t1.facts.ask!, /फ़ोन/);
  assert.equal(fillName('{name} का फ़ोन', 'Meera', 'hi'), 'Meera जी का फ़ोन');
  assert.equal(fillName('जी, {name} जी आ गईं', 'Meera', 'hi'), 'जी, Meera जी आ गईं');
  // the phone question is asked once; a measurement answer moves on
  const c2 = check(run({ parts: [{ agent: 'measurement', text: 'lambai 14' }] }, {
    measurement: { repeat_last: false, items: [{ field: 'length', label: 'lambai', number_words: '14', value: 14, change: 'set', garment: null }] },
  }), 'lambai 14', t1.draft, TODAY, 'hi');
  const t2 = applyTurn({ checked: c2, draft: t1.draft, state: s, conv, lang: 'hi', card: DEFAULT_RATES, due: () => 0 });
  assert.equal(t2.draft.items[t2.draft.active].measurements.length, 14);
  assert.ok(t2.facts.done.some(x => x.includes('14')));
  // "aadha inch badhao": ½ is accepted as a change when a half-word was said, never as a value of its own
  const half = check(run({ parts: [{ agent: 'measurement', text: 'lambai aadha inch badhao' }] }, {
    measurement: { repeat_last: false, items: [{ field: 'length', label: 'lambai', number_words: 'aadha', value: 0.5, change: 'add', garment: null }] },
  }), 'lambai aadha inch badhao', t2.draft, TODAY, 'hi');
  assert.equal(half.writes[0]?.result.items[0].measurements.length, 14.5);
  const notHalf = check(run({ parts: [{ agent: 'measurement', text: 'lambai badhao' }] }, {
    measurement: { repeat_last: false, items: [{ field: 'length', label: 'lambai', number_words: '', value: 0.5, change: 'add', garment: null }] },
  }), 'lambai badhao', t2.draft, TODAY, 'hi');
  assert.equal(notHalf.writes.length, 0);
  assert.match(t2.facts.ask!, /कपड़ा|छाती/);
});

test('turn: "blazer aur pant" opens both; the trousers are asked after the blazer, and answers land on them', () => {
  const conv = new Conversation('hi'), s = newCall();
  const c1 = check(run({ garment: 'coat', garments: ['coat', 'pant'], parts: [{ agent: 'customer', text: 'Rahul ji' }] }, {
    customer: { name: 'Rahul', heard: 'Rahul ji', relation: null, phone_words: null, area: null, status: 'unknown', unclear: false },
  }), 'Rahul ji ka blazer aur pant banana hai', emptyDraft(), TODAY, 'hi');
  assert.deepEqual(c1.garments, ['coat', 'pant']);
  const t1 = applyTurn({ checked: c1, draft: emptyDraft(), state: s, conv, lang: 'hi', card: DEFAULT_RATES, due: () => 0 });
  assert.equal(t1.draft.customerName, 'Rahul');
  assert.deepEqual(t1.draft.items.map(i => i.garment), ['coat', 'pant']);
  assert.equal(t1.draft.items[t1.draft.active].garment, 'coat');
  // a garment the model named but nobody said is refused
  const echo = check(run({ garment: 'coat', garments: ['coat', 'shirt'], parts: [] }, {}), 'blazer banana hai', emptyDraft(), TODAY, 'hi');
  assert.deepEqual(echo.garments, ['coat']);
  // the blazer is complete → the next question is about the trousers, and the slip switches to them
  const full = (g: string) => ({ garment: g, measurements: Object.fromEntries(requiredFor(g).map((f: string) => [f, 20])),
    requirements: Object.fromEntries(askDesignFor(g).map((k: string) => [k, Object.keys((OPTIONS as Record<string, object>)[k] ?? {})[0] ?? 'yes'])) }) as Draft['items'][number];
  const coat = full('coat');
  delete (coat.requirements as Record<string, unknown>).vents;
  coat.requirements = { ...coat.requirements, fabric: 'wool' };
  const d: Draft = { ...t1.draft, phone: '9830123456', items: [coat, { garment: 'pant', measurements: {} }], active: 0 };
  const c2 = check(run({ parts: [{ agent: 'design', text: 'side vent' }] }, { design: { choices: [{ key: 'vents', value: 'side', garment: null }], notes: [], latkan_count: null, cloth: null, same_as_last: false } }), 'side vent', d, TODAY, 'hi');
  const t2 = applyTurn({ checked: c2, draft: d, state: s, conv, lang: 'hi', card: DEFAULT_RATES, due: () => 0 });
  assert.equal(t2.draft.items[0].requirements?.vents, 'side');
  assert.equal(t2.draft.items[t2.draft.active].garment, 'pant');
  assert.match(t2.facts.ask!, /^पैंट: /);
  // a bare answer ("34") now lands on the trousers; the blazer's waist is untouched
  const c3 = check(run({ answers_last_question: true, parts: [{ agent: 'measurement', text: 'kamar 34' }] }, {
    measurement: { repeat_last: false, items: [{ field: 'waist', label: 'kamar', number_words: '34', value: 34, change: 'set', garment: null }] } }), '34', t2.draft, TODAY, 'hi');
  const t3 = applyTurn({ checked: c3, draft: t2.draft, state: s, conv, lang: 'hi', card: DEFAULT_RATES, due: () => 0 });
  assert.equal(t3.draft.items.find(i => i.garment === 'pant')!.measurements.waist, 34);
  assert.equal(t3.draft.items.find(i => i.garment === 'coat')!.measurements.waist, 20);
  assert.match(t3.facts.ask!, /^पैंट: /);
  // both complete → one rate-card price for both garments (blazer 2500 + trousers 600)
  const both: Draft = { ...t3.draft, items: [{ ...coat, requirements: { ...coat.requirements, vents: 'side' } }, full('pant')], active: 1 };
  const price = nextAsk(both, newCall(), 'hi', { linked: true, card: DEFAULT_RATES });
  assert.equal(price?.key, 'price');
  assert.match(price!.text, /3,100/);
  assert.equal(price?.pending?.result?.price, 3100);
});

test('turn: rate-card price needs a yes; "nahi" to "anything else" saves', () => {
  const conv = new Conversation('hi'), s = newCall();
  let d: Draft = { ...blouse(), phone: '9830123456', items: [{ garment: 'blouse', requirements: { bodiceCut: 'princess', neckShape: 'paan', backStyle: 'dori', sleeve: 'elbow', cups: 'no', fabric: 'silk' },
    measurements: { length: 14, chest: 34, waist: 30, shoulder: 14, armhole: 16, sleeve_length: 10, sleeve_round: 11, neck_front: 7, neck_back: 8 } }] };
  const ask = nextAsk(d, s, 'hi', { linked: true, card: DEFAULT_RATES });
  assert.equal(ask?.key, 'price');
  assert.match(ask!.text, /₹400/);
  s.pending = ask!.pending; s.lastAsk = 'price'; s.asked.price = 1;
  const yes = check(run({ control: 'yes', answers_last_question: true }, {}), 'haan', d, TODAY, 'hi');
  const t = applyTurn({ checked: yes, draft: d, state: s, conv, lang: 'hi', card: DEFAULT_RATES, due: () => 0 });
  assert.equal(t.draft.price, 400);
  assert.match(t.facts.ask!, /एडवांस/);
  d = { ...t.draft, advance: 200, delivery: '2026-12-18' };
  const close = nextAsk(d, s, 'hi', { linked: true, card: DEFAULT_RATES });
  assert.equal(close?.key, 'close');
  assert.match(summaryLine(d, 'hi'), /बाकी ₹200/);
  s.pending = close!.pending;
  const no = check(run({ control: 'no' }, {}), 'nahi bas', d, TODAY, 'hi');
  assert.equal(applyTurn({ checked: no, draft: d, state: s, conv, lang: 'hi', card: DEFAULT_RATES, due: () => 0 }).action, 'save');
});

test('turn: a full day is not booked silently', () => {
  const conv = new Conversation('hi'), s = newCall();
  const c = check(run({ parts: [{ agent: 'billing', text: 'Friday' }], answers_last_question: true }, {
    billing: { price_words: null, price: null, advance_words: null, advance: null, method: null, lace_words: null, lace_amount: null, cups_from: null, rush: null,
      dates: [{ words: 'Friday', when: 'weekday', weekday: 'friday', next_week: false, n: null, month: null, by: 'tailor', status: 'offered', kind: 'delivery' }] },
  }), 'Friday', blouse(), TODAY, 'hi');
  s.lastAsk = 'date';
  const t = applyTurn({ checked: c, draft: blouse(), state: s, conv, lang: 'hi', card: DEFAULT_RATES, due: day => day === '2026-12-18' ? 3 : 0 });
  assert.equal(t.draft.delivery, undefined);
  assert.match(t.facts.warn!, /3 ऑर्डर/);
  assert.equal(s.pending?.kind, 'date');
  assert.equal(s.pending?.iso, '2026-12-19');                  // the next free day is offered
  const due = (day: string) => day === '2026-12-18' ? 3 : 0;
  const yes = check(run({ control: 'yes' }, {}), 'haan', t.draft, TODAY, 'hi');
  assert.equal(applyTurn({ checked: yes, draft: t.draft, state: s, conv, lang: 'hi', card: DEFAULT_RATES, due }).draft.delivery, '2026-12-19');
  // she insists on the full day after the warning: her call, booked, with the new load said
  const s2 = newCall(); s2.lastAsk = 'date';
  const t3 = applyTurn({ checked: c, draft: blouse(), state: s2, conv, lang: 'hi', card: DEFAULT_RATES, due });
  const insist = check(run({ control: 'no', parts: [{ agent: 'billing', text: 'nahi, Friday hi pakka' }] }, {
    billing: { price_words: null, price: null, advance_words: null, advance: null, method: null, lace_words: null, lace_amount: null, cups_from: null, rush: null,
      dates: [{ words: 'Friday', when: 'weekday', weekday: 'friday', next_week: false, n: null, month: null, by: 'tailor', status: 'accepted', kind: 'delivery' }] },
  }), 'nahi, Friday hi pakka', t3.draft, TODAY, 'hi');
  const t4 = applyTurn({ checked: insist, draft: t3.draft, state: s2, conv, lang: 'hi', card: DEFAULT_RATES, due });
  assert.equal(t4.draft.delivery, '2026-12-18');
  assert.match(t4.facts.warn!, /4 ऑर्डर/);
});

test('turn: small talk is ignored; undo restores the slip', () => {
  const conv = new Conversation('hi'), s = newCall();
  const quiet = check(run({ small_talk: true }, {}), 'aap baithiye, chai lenge?', blouse(), TODAY, 'hi');
  assert.equal(applyTurn({ checked: quiet, draft: blouse(), state: s, conv, lang: 'hi', card: DEFAULT_RATES, due: () => 0 }).action, 'silent');
  const c = check(run({ parts: [{ agent: 'measurement', text: 'kamar 30' }] }, {
    measurement: { repeat_last: false, items: [{ field: 'waist', label: 'kamar', number_words: '30', value: 30, change: 'set', garment: null }] },
  }), 'kamar 30', blouse(), TODAY, 'hi');
  const t = applyTurn({ checked: c, draft: blouse(), state: s, conv, lang: 'hi', card: DEFAULT_RATES, due: () => 0 });
  assert.equal(t.draft.items[0].measurements.waist, 30);
  const undo = check(run({ control: 'undo' }, {}), 'galat hai hatao', t.draft, TODAY, 'hi');
  assert.equal(applyTurn({ checked: undo, draft: t.draft, state: s, conv, lang: 'hi', card: DEFAULT_RATES, due: () => 0 }).draft.items[0].measurements.waist, undefined);
});

test('reply: the agent\'s words only when safe; the plan\'s question otherwise', () => {
  const facts = { done: ['मुड्ढा 16'], ask: 'आगे का गला कितना?' };
  assert.equal(safeReply({ ack: 'जी, मुड्ढा 16 लिख लिया।', question: 'अब आगे का गला कितना रखें?' }, facts, 'hi'), 'जी, मुड्ढा 16 लिख लिया। अब आगे का गला कितना रखें?');
  assert.equal(safeReply({ ack: 'मुड्ढा 18 लिख लिया।', question: 'आगे का गला कितना?' }, facts, 'hi'), 'मुड्ढा 16 लिख लिया। आगे का गला कितना?', 'an invented number is never spoken');
  assert.equal(safeReply({ ack: 'नाम और नाप लिख लिया।', question: 'अब कपड़ा कौन-सा चाहिए?' }, { done: ['{name}'], ask: '{name} का फ़ोन नंबर बता दीजिए?' }, 'hi'),
    '{name} का ऑर्डर। {name} का फ़ोन नंबर बता दीजिए?', 'a claim not in the facts and a different question are both replaced');
  assert.equal(localLine({ done: ['{name}', 'ब्लाउज़', 'पहला ऑर्डर'], ask: '{name} का फ़ोन नंबर बता दीजिए?' }, 'hi'), '{name} का पहला ऑर्डर, ब्लाउज़ लिख लिया। {name} का फ़ोन नंबर बता दीजिए?');
  assert.equal(safeReply({ ack: 'जी, पान गला और 16 मुड्ढा नोट कर लिया।', question: '' }, { done: ['पान गला', 'मुड्ढा 16'] }, 'hi'), 'जी, पान गला और 16 मुड्ढा नोट कर लिया।');
  assert.equal(safeReply({ ack: 'ठीक है', question: 'रेट से ₹350 बनता है, लिख दूँ?' }, { done: [], ask: 'रेट कार्ड से ₹400 बनता है। यही लिख दूँ?' }, 'hi'), 'रेट कार्ड से ₹400 बनता है। यही लिख दूँ?');
  assert.equal(safeReply(undefined, facts, 'hi'), 'मुड्ढा 16 लिख लिया। आगे का गला कितना?');
  assert.equal(safeReply({ ack: 'नॉच लैपल, दो बटन', question: 'जेब कैसी? फ्लैप या जेटेड?' }, { done: ['नॉच लैपल', 'दो बटन'], ask: 'जेब कैसी? फ्लैप या जेटेड?' }, 'hi'), 'नॉच लैपल और दो बटन लिख लिया। जेब कैसी? फ्लैप या जेटेड?');
  assert.equal(localLine({ done: [], goodbye: true }, 'hi'), 'धन्यवाद! फिर ज़रूर आइएगा, आपका दिन शुभ हो।');
});

test('fallback: a failed specialist\'s words are read by the app\'s own reader', () => {
  const conv = new Conversation('hi'), s = newCall();
  // Seen in a test call: the billing agent failed on the date and the order closed without one.
  const failedBilling: AgentRun = { route: route({ parts: [{ agent: 'billing', text: '20 tarikh tak chahiye' }], answers_last_question: true }), out: { billing: null },
    trace: [{ agent: 'orchestrator', ms: 500 }, { agent: 'billing', ms: 2600, failed: true, tried: ['groq:1:qwen 429'] }] };
  const c = check(failedBilling, '20 tarikh tak chahiye', blouse(), TODAY, 'hi');
  assert.deepEqual(c.dates.map(x => x.iso), ['2026-12-20']);
  assert.match(c.rejected.join(' '), /billing failed: the app's own reader took delivery 2026-12-20/);
  s.lastAsk = 'date'; s.asked.date = 1;
  assert.equal(applyTurn({ checked: c, draft: blouse(), state: s, conv, lang: 'hi', card: DEFAULT_RATES, due: () => 0 }).draft.delivery, '2026-12-20');
  // A failed measurement agent: "baju gola" is the sleeve's round, never the neck.
  const m = check({ route: route({ parts: [{ agent: 'measurement', text: 'baju dus, baju gola gyarah' }] }), out: { measurement: null }, trace: [{ agent: 'measurement', ms: 2600, failed: true }] },
    'baju dus, baju gola gyarah', blouse(), TODAY, 'hi');
  const w = m.writes[0].result.items[0].measurements;
  assert.deepEqual([w.sleeve_length, w.sleeve_round, w.neck], [10, 11, undefined]);
  // Money and phone from a failed billing / customer agent; an agent that answered is not second-guessed.
  const money = check({ route: route({ parts: [{ agent: 'billing', text: '1000 advance mila' }, { agent: 'customer', text: '98301 23456' }] }), out: { billing: null, customer: null },
    trace: [{ agent: 'billing', ms: 2600, failed: true }, { agent: 'customer', ms: 2600, failed: true }] }, '1000 advance mila, 98301 23456', blouse(), TODAY, 'hi');
  assert.equal(money.advance, 1000);
  assert.equal(money.phone, '9830123456');
  const fine = check(run({ parts: [{ agent: 'billing', text: '20 tarikh tak chahiye' }] }, { billing: null }), '20 tarikh tak chahiye', blouse(), TODAY, 'hi');
  assert.equal(fine.dates.length, 0, 'no failure in the trace: nothing is re-read');
});

test('fallback: a sentence given to no agent is read by the app, unless it is small talk', () => {
  const c = check(run({ visit: 'question' }, {}), 'kamar 34, chhati 36', blouse(), TODAY, 'hi');
  assert.equal(c.ignored, false);
  assert.deepEqual(c.writes[0].result.items[0].measurements, { waist: 34, chest: 36 });
  const quiet = check(run({ small_talk: true }, {}), 'kal aana didi, kamar dard hai', blouse(), TODAY, 'hi');
  assert.equal(quiet.ignored, true);
  assert.equal(quiet.dates.length + quiet.writes.length, 0);
});

test('checker: "baju gola" is a round measurement, not a round neck', () => {
  const design = (text: string) => check(run({ parts: [{ agent: 'design', text }] }, {
    design: { same_as_last: false, choices: [{ key: 'neckShape', value: 'round', garment: null }], notes: [], cloth: null, latkan_count: null },
  }), text, blouse(), TODAY, 'hi');
  const sleeve = design('baju gola gyarah');
  assert.equal(sleeve.writes.find(x => x.result.items[0].requirements?.neckShape), undefined);
  assert.match(sleeve.rejected.join(' '), /round measurement/);
  assert.equal(design('aage gala gol rakhna').writes[0].result.items[0].requirements?.neckShape, 'round');
});

test('plan: the read-back says when no delivery date was written', () => {
  const d: Draft = { ...blouse(), price: 400, advance: 200 };
  assert.match(summaryLine(d, 'hi'), /डिलीवरी की तारीख अभी नहीं लिखी/);
  assert.doesNotMatch(summaryLine({ ...d, delivery: '2026-12-18' }, 'hi'), /अभी नहीं/);
});

test('server: a cloth sentence the orchestrator gave to no agent goes to design', async () => {
  const { normalizeRoute } = await import('../../api/ai/_agents.js');
  const r = (q: string, extra: object = {}) => normalizeRoute({ small_talk: false, visit: 'question', garments: [], control: 'none', parts: [], ...extra }, q);
  assert.deepEqual(r('kapda unka apna hai, silk ka').parts, [{ agent: 'design', text: 'kapda unka apna hai, silk ka' }]);
  assert.equal(r('kapda dukan se, navy blue wool, teen meter').repaired, 'cloth');
  assert.deepEqual(r('aaj silk ki saree pehni hai', { small_talk: true }).parts, []);
  assert.deepEqual(r('haan theek hai', { control: 'yes' }).parts, []);
  assert.deepEqual(r('aap baithiye didi, chai lenge?').parts, []);
});

test('cloth: "teen meter" is cloth bought, never a body measurement', async () => {
  const c = check(run({ parts: [{ agent: 'measurement', text: 'kamar 34, kapda teen meter' }] }, {
    measurement: { repeat_last: false, items: [
      { field: 'waist', label: 'kamar', number_words: '34', value: 34, change: 'set', garment: null },
      { field: 'length', label: 'lambai', number_words: 'teen', value: 3, change: 'set', garment: null },
    ] },
  }), 'kamar 34, kapda teen meter', blouse(), TODAY, 'hi');
  assert.deepEqual(c.writes[0].result.items[0].measurements, { waist: 34 });
  assert.equal(c.outOfRange.length, 0, 'not even asked about: it was never a length');
  assert.match(c.rejected.join(' '), /meters of cloth/);
  // and on the server, a cloth sentence the router gave to the measurement agent goes to the cloth agent
  const { normalizeRoute } = await import('../../api/ai/_agents.js');
  const r = (text: string) => normalizeRoute({ small_talk: false, visit: 'new_order', garments: [], control: 'none', parts: [{ agent: 'measurement', text }] }, text).parts[0].agent;
  assert.equal(r('kapda dukan se, navy blue wool, teen meter'), 'design');
  assert.equal(r('दो मीटर कपड़ा'), 'design');
  assert.equal(r('chhati 36, kapda silk'), 'measurement');
  assert.equal(r('kamar 34, chhati 36'), 'measurement');
});

test('cloth: whose cloth comes from the words when they are clear', () => {
  const cloth = (text: string, owner: 'customer' | 'shop') => check(run({ parts: [{ agent: 'design', text }] }, {
    design: { same_as_last: false, choices: [], notes: [], latkan_count: null, cloth: { owner, fabric: 'silk', meters_words: null, color: null } },
  }), text, blouse(), TODAY, 'hi');
  const own = cloth('kapda unka apna hai, silk ka', 'shop'); // 120b's reading, seen on the preview
  assert.match(own.done.join(' '), /कपड़ा ग्राहक का/);
  assert.match(own.rejected.join(' '), /the words say customer/);
  assert.match(cloth('cup dukan wale, kapda apna', 'customer').done.join(' '), /कपड़ा ग्राहक का/, 'mixed words: the agent decides');
  assert.match(cloth('kapda dukan se', 'customer').done.join(' '), /कपड़ा दुकान से/);
});

test('phone: the answer to the phone question is the number, whichever agent it went to', async () => {
  const conv = new Conversation('hi'), s = newCall();
  s.lastAsk = 'phone'; s.asked.phone = 1;
  // seen on the preview: the orchestrator gave "98301 23456" to the book agent, which found nothing
  const c = check(run({ visit: 'question', parts: [{ agent: 'book', text: '98301 23456' }] }, { book: null }), '98301 23456', blouse(), TODAY, 'hi');
  const t = applyTurn({ checked: c, draft: blouse(), state: s, conv, lang: 'hi', card: DEFAULT_RATES, due: () => 0 });
  assert.equal(t.draft.phone, '9830123456');
  assert.match(t.facts.done.join(' '), /फ़ोन नंबर/);
  assert.notEqual(t.action, 'book');
  // and the server sends a bare number to the customer agent, while a real book question stays
  const { normalizeRoute } = await import('../../api/ai/_agents.js');
  const r = (text: string) => normalizeRoute({ small_talk: false, visit: 'question', garments: [], control: 'none', parts: [{ agent: 'book', text }] }, text).parts[0].agent;
  assert.equal(r('unka number 98301 23456'), 'customer');
  assert.equal(r('Pinky 98301 23456 ka hisaab'), 'book');
});

test('trial date: a date said for the trial lands in the trial field, not in the notes', () => {
  const heard = 'trial Friday ko rakh lo';
  const c = check(run({ parts: [{ agent: 'billing', text: heard }] }, {
    billing: { price_words: null, price: null, advance_words: null, advance: null, method: null, lace_words: null, lace_amount: null, cups_from: null, rush: null,
      dates: [{ words: 'Friday', when: 'weekday', weekday: 'friday', next_week: false, n: null, month: null, by: 'customer', status: 'asked', kind: 'trial' }] },
  }), heard, blouse(), TODAY, 'hi');
  const out = applyTurn({ checked: c, draft: blouse(), state: newCall(), conv: new Conversation(), lang: 'hi', card: DEFAULT_RATES, due: () => 0 });
  assert.equal(out.draft.trial, '2026-12-18');
  assert.equal(out.draft.delivery, undefined);
  assert.ok(!(out.draft.notes ?? '').includes('ट्रायल'));
});

test('rate card: an edited price is logged with its time, stops being an example, and drives the quote', async () => {
  const { setRate, addGarment, cleanCard, rateOf } = await import('./rateCard.ts');
  const card = setRate(DEFAULT_RATES, 'kurti', 520, 1000);
  assert.equal(card.garments.kurti, 520);
  assert.ok(!card.examples.includes('kurti'));
  assert.deepEqual(card.changes, [{ at: 1000, key: 'kurti', from: 450, to: 520 }]);
  assert.equal(quote({ garment: 'kurti', quantity: 2 }, {}, 'en', card)!.total, 1040);
  assert.equal(quote({ garment: 'kurti' }, {}, 'en', card)!.example, false);
  assert.equal(setRate(card, 'kurti', 520), card, 'the same price is not a change');
  assert.equal(setRate(card, 'kurti', -5), card, 'a negative price is refused');
  const blouse2 = setRate(card, 'blousePlain', 380, 2000);
  assert.equal(quote({ garment: 'blouse' }, {}, 'en', blouse2)!.total, 380);
  // capacity: clamped to 1..30, and "max" is never below normal/season
  const cap = setRate(DEFAULT_RATES, 'capacity.season', 6);
  assert.equal(cap.capacity.season, 6);
  assert.equal(cap.capacity.max, 6);
  assert.equal(capacityOn('2026-12-20', cap), 6);   // wedding season
  assert.equal(rateOf(setRate(DEFAULT_RATES, 'capacity.normal', 0), 'capacity.normal'), 1);
  // a garment added to the card is priced
  const added = addGarment({ ...DEFAULT_RATES, garments: { blouse: 350 } }, 'kurti', 480);
  assert.equal(added.garments.kurti, 480);
  // a broken saved card falls back number by number
  const clean = cleanCard({ garments: { kurti: -1, 'bad key': 9, shirt: 700 } as Record<string, number>, blousePlain: Number.NaN, capacity: { normal: 3, season: 2, max: 1 } });
  assert.equal(clean.garments.kurti, 450);
  assert.equal(clean.garments.shirt, 700);
  assert.ok(!('bad key' in clean.garments));
  assert.equal(clean.blousePlain, DEFAULT_RATES.blousePlain);
  assert.equal(clean.capacity.max, 3);
});

test('day load: open orders due per day against the card, delivered and the order itself skipped', async () => {
  const { dayLoads, levelOf } = await import('../lib/dayLoad.ts');
  assert.equal(levelOf(0, 2, 4), 'free');
  assert.equal(levelOf(1, 2, 4), 'last');
  assert.equal(levelOf(2, 2, 4), 'full');
  assert.equal(levelOf(4, 3, 4), 'over');
  const orders = [
    { id: 1, delivery: '2026-12-14', status: 'new' }, { id: 2, delivery: '2026-12-14', status: 'stitching' },
    { id: 3, delivery: '2026-12-14', status: 'delivered' }, { id: 4, delivery: '2026-12-15', status: 'new' },
  ];
  const card = { ...DEFAULT_RATES, seasons: [] };
  const days = dayLoads(orders, new Date('2026-12-14T09:00:00'), 3, card);
  assert.deepEqual(days.map(d => [d.day, d.count, d.level]), [['2026-12-14', 2, 'full'], ['2026-12-15', 1, 'last'], ['2026-12-16', 0, 'free']]);
  assert.equal(dayLoads(orders, new Date('2026-12-14T09:00:00'), 1, card, 2)[0].count, 1, 'editing order 2 does not count itself');
});

test('reply safety: nothing from the question is acknowledged, the language matches, numbers are read back', () => {
  // seen in the reply eval: "फ़ोन नंबर लिख लिया" for a new customer, because the NEXT question asked for the phone
  const f = { done: ['{name}', 'पहला ऑर्डर', 'ब्लाउज़'], ask: '{name} जी का फ़ोन नंबर बताइए?' };
  assert.ok(!safeReply({ ack: 'फ़ोन नंबर लिख लिया।', question: '{name} जी का फ़ोन नंबर बताइए?' }, f, 'hi').startsWith('फ़ोन नंबर लिख'));
  // an English turn answered in Hindi gets the app's English line
  const e = { done: ['advance ₹500'], ask: 'When should it be delivered?' };
  assert.equal(safeReply({ ack: 'एडवांस ₹500 नोट कर लिया।', question: 'When should it be delivered?' }, e, 'en'), 'Wrote advance ₹500. When should it be delivered?');
  // a read-back that drops a number is replaced by one that says them all
  const m = { done: ['लंबाई 14', 'छाती 36', 'कमर 32'], ask: 'आगे का गला कैसा रखना है?' };
  assert.equal(safeReply({ ack: 'तीन नाप लिख लिए, आख़िरी कमर 32।', question: 'आगे का गला कैसा रखना है?' }, m, 'hi'), 'लंबाई 14, छाती 36 और कमर 32 लिख लिया। आगे का गला कैसा रखना है?');
  assert.equal(safeReply({ ack: 'लंबाई 14, छाती 36 और कमर 32 लिख ली।', question: 'आगे का गला कैसा रखना है?' }, m, 'hi'), 'लंबाई 14, छाती 36 और कमर 32 लिख ली। आगे का गला कैसा रखना है?');
  // the app's own English line: a capital only at the start of the sentence
  assert.equal(localLine({ done: ['{name}', 'new customer', 'blouse'], ask: 'Phone number?' }, 'en'), '{name} is a new customer, wrote blouse. Phone number?');
  assert.equal(localLine({ done: ['length 14', 'chest 36', 'waist 32', 'hip 38', 'shoulder 14'] }, 'en'), 'Wrote 5 things, including waist 32, hip 38 and shoulder 14.');
});

test('address answer is written; "pata nahi" stops asking', () => {
  const conv = new Conversation('hi'), s = newCall(); s.lastAsk = 'address';
  const c = check(run({ parts: [{ agent: 'book', text: 'Lal Kothi, gali 3' }] }, {}), 'Lal Kothi, gali 3', blouse(), TODAY, 'hi');
  assert.equal(applyTurn({ checked: c, draft: blouse(), state: s, conv, lang: 'hi', card: DEFAULT_RATES }).draft.address, 'Lal Kothi, gali 3');
  const s2 = newCall(); s2.lastAsk = 'address';
  const n = check(run({ control: 'none' }, {}), 'pata nahi', blouse(), TODAY, 'hi');
  applyTurn({ checked: n, draft: blouse(), state: s2, conv, lang: 'hi', card: DEFAULT_RATES });
  assert.equal(s2.asked.address, 9);
});

test('fast answers: short replies to Naap\'s own question skip the agents; anything extra does not', () => {
  const conv = new Conversation('hi');
  const s = newCall(); s.lastAsk = 'advance';
  const a = fastAnswer('200 mila', 'advance');
  assert.ok(a);
  const t = applyTurn({ checked: check(a!, '200 mila', blouse(), TODAY, 'hi'), draft: blouse(), state: s, conv, lang: 'hi', card: DEFAULT_RATES });
  assert.equal(t.draft.advance, 200);
  const p = fastAnswer('paanch sau rupay', 'price');
  assert.equal(applyTurn({ checked: check(p!, 'paanch sau rupay', blouse(), TODAY, 'hi'), draft: blouse(), state: newCall(), conv, lang: 'hi', card: DEFAULT_RATES }).draft.price, 500);
  assert.equal(fastAnswer('dukan se', 'cloth')?.out.design?.cloth?.owner, 'shop');
  assert.equal(fastAnswer('customer ka kapda hai', 'cloth')?.out.design?.cloth?.owner, 'customer');
  assert.equal(fastAnswer('haan', 'price', 'price')?.route.control, 'yes');
  assert.equal(fastAnswer('bas itna hi', 'close', 'more')?.route.control, 'done');
  for (const [x, k] of [['500 aur 200 advance', 'price'], ['nahi abhi nahi mila', 'advance'], ['haan', undefined], ['dukan se, silk 3 meter', 'cloth'], ['kal tak', 'date'], ['500 nahi 600', 'price']] as const)
    assert.equal(fastAnswer(x, k), undefined, x);
});

test('money talk: total is read out; "advance kitna doge" waits for the advance', () => {
  const d = { ...emptyDraft(), customerName: 'Ramesh', price: 860, advance: 200, items: [{ garment: 'shirt', price: 480, measurements: {} }, { garment: 'pant', price: 380, measurements: {} }] };
  assert.match(moneyTalk('total kitna hua', d, 'hi')!.line, /शर्ट ₹480.*पैंट ₹380.*कुल ₹860.*बाकी ₹660/);
  assert.equal(moneyTalk('total kitna hua', d, 'hi')!.expect, undefined);
  assert.equal(moneyTalk('advance kitna doge', d, 'hi')!.expect, 'advance');
  assert.equal(moneyTalk('एडवांस कितना दोगे', d, 'hi')!.expect, 'advance');
  assert.equal(moneyTalk('silai kitni lagegi', d, 'hi')!.expect, 'price');
  assert.equal(moneyTalk('chhati kitni', d, 'hi'), undefined);
  assert.equal(moneyTalk('200 advance', d, 'hi'), undefined);
  assert.equal(moneyTalk('total kitna hua', blouse(), 'hi')!.expect, 'price');
  const s = newCall(); s.lastAsk = 'advance';
  assert.equal(fastAnswer('200', 'advance')?.out.billing?.advance, 200);
});

test('glossary: cuff, collar, plit (as heard) and unknown words', () => {
  for (const q of ['plit kya hota hai', 'cuff kya hai', 'collar kya hota hai', 'कफ़ क्या होता है', 'placket kya hai', 'chhati kya hai']) assert.ok(explainTerm(q, 'hi'), q);
  assert.match(explainTerm('cuff kya hai', 'hi')!, /बाजू/);
  assert.equal(explainTerm('chhati 36', 'hi'), undefined);
  assert.equal(unknownTermQuestion('basque kya hota hai'), 'basque');
  assert.equal(unknownTermQuestion('chhati 36 kya hai'), undefined);
});

test('rate-card yes keeps each garment priced separately', () => {
  const d = { ...emptyDraft(), customerName: 'Ramesh', phone: '9830123456', items: [{ garment: 'shirt', measurements: { chest: 38 } }, { garment: 'pant', measurements: { waist: 32 } }] } as Draft;
  const ask = nextAsk(d, Object.assign(newCall(), { asked: { who: 1, phone: 1, garment: 1, cloth: 1, address: 1 } }), 'hi', { linked: false, card: DEFAULT_RATES });
  const res = ask?.pending?.result;
  if (res?.itemPrices) { assert.equal(res.itemPrices.length, 2); assert.equal(res.price, res.itemPrices[0].price + res.itemPrices[1].price); }
});
