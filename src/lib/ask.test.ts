import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { answer, garmentIn, intentFromModel, understand, whoIn, type Intent } from './ask.ts';
import type { Order } from './db.ts';
import { HELDOUT } from './ask.heldout.ts';

const NOW = new Date(2026, 11, 13, 10, 0);
const iso = (d: number) => { const x = new Date(NOW.getTime() + d * 864e5); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
let id = 0;
const o = (over: Partial<Order>): Order => ({ id: ++id, customerId: 1, customerName: 'प्रिया', items: [{ garment: 'blouse', measurements: {} }], status: 'new', createdAt: NOW.getTime() - 5 * 864e5, updatedAt: NOW.getTime(), ...over });

// A small book like the sample shop's: Hindi names, a home name, two orders for one customer.
const BOOK: Order[] = [
  o({ customerId: 1, customerName: 'प्रिया', price: 800, advance: 200, delivery: iso(0), status: 'stitching' }),
  o({ customerId: 1, customerName: 'प्रिया', price: 1200, advance: 1200, status: 'delivered', delivery: iso(-30), createdAt: NOW.getTime() - 40 * 864e5 }),
  o({ customerId: 2, customerName: 'निशा', homeName: 'पिंकी', items: [{ garment: 'kurti', measurements: {} }], price: 650, advance: 300, delivery: iso(1), status: 'cutting' }),
  o({ customerId: 3, customerName: 'बबीता', price: 900, advance: 300, delivery: iso(-3), status: 'stitching' }),
  o({ customerId: 4, customerName: 'रिंकी', price: 700, advance: 200, payments: [{ at: NOW.getTime() - 3.6e6, amount: 200, method: 'upi' }], delivery: iso(0), status: 'ready' }),
  o({ customerId: 5, customerName: 'Mohan Lal', items: [{ garment: 'kurta', measurements: {} }, { garment: 'pant', measurements: {} }], price: 1500, advance: 500, delivery: iso(4), status: 'new' }),
  o({ customerId: 6, customerName: 'शबाना', items: [{ garment: 'blouse', measurements: {} }], price: 600, advance: 100, delivery: iso(2), status: 'trial' }),
  o({ customerId: 6, customerName: 'शबाना', items: [{ garment: 'lehenga', measurements: {} }], price: 3000, advance: 1000, delivery: iso(6), status: 'cutting' }),
];

const brief = (i: Intent) => i.kind === 'list' || i.kind === 'money' ? `${i.kind}:${i.which}` : 'name' in i ? `${i.kind}:${i.name}${i.kind === 'set' ? ':' + i.status : ''}${i.kind === 'pay' ? ':' + i.amount + (i.method ? ':' + i.method : '') : ''}` : i.kind;

// 60 phrases a tailor would actually say (Hindi in Devanagari, Hinglish in Latin, English), with the intent each must give.
export const EVAL: [string, string][] = [
  ['आज किसकी डिलीवरी है', 'list:due'], ['आज किसका देना है?', 'list:due'], ['aaj kiski delivery hai', 'list:due'], ['who is due today', 'list:due'],
  ['aaj kya dena hai', 'list:due'], ['today deliveries', 'list:due'],
  ['कल किसकी डिलीवरी है', 'list:tomorrow'], ['kal kiska dena hai', 'list:tomorrow'], ['what is due tomorrow', 'list:tomorrow'],
  ['इस हफ़्ते की डिलीवरी', 'list:week'], ['is hafte kya dena hai', 'list:week'], ['deliveries this week', 'list:week'],
  ['कौन लेट है', 'list:late'], ['late orders', 'list:late'], ['kaun kaun late hai', 'list:late'], ['कौन से ऑर्डर देर से हैं', 'list:late'],
  ['क्या क्या तैयार है', 'list:ready'], ['ready orders', 'list:ready'], ['kya taiyar rakha hai', 'list:ready'],
  ['ट्रायल पर कौन है', 'list:trial'], ['trial pe kaun hai', 'list:trial'],
  ['किसका पैसा बाकी है', 'list:collect'], ['kiska paisa baki hai', 'list:collect'], ['who owes me', 'list:collect'],
  ['कुल कितना बाकी है', 'money:owed'], ['total kitna lena hai', 'money:owed'], ['how much is owed in total', 'money:owed'],
  ['आज कितने पैसे मिले', 'money:today'], ['aaj kitna mila', 'money:today'], ['how much did I get today', 'money:today'],
  ['इस हफ़्ते कितने मिले', 'money:week'], ['how much came in this week', 'money:week'],
  ['आज का हाल बताओ', 'brief'], ['aaj ka kaam kya hai', 'brief'], ['give me the summary', 'brief'],
  ['प्रिया का कितना बाकी है', 'balance:प्रिया'], ['priya ka kitna baki hai', 'balance:प्रिया'], ['how much does priya owe', 'balance:प्रिया'],
  ['पिंकी का कितना बाकी है', 'balance:पिंकी'], ['babita ka baaki', 'balance:बबीता'],
  ['प्रिया का ब्लाउज़ तैयार है', 'set:प्रिया:ready'], ['priya ka blouse ready hai', 'set:प्रिया:ready'], ['mark priya ready', 'set:प्रिया:ready'],
  ['बबीता का कटिंग हो गया', 'set:बबीता:cutting'], ['रिंकी ले गई', 'set:रिंकी:delivered'], ['rinki le gayi', 'set:रिंकी:delivered'], ['निशा का कुर्ती ट्रायल पर है', 'set:निशा:trial'],
  ['क्या प्रिया का ब्लाउज़ तैयार है?', 'where:प्रिया'], ['priya ka order kahan tak hai', 'where:प्रिया'], ["where is mohan lal's order", 'where:Mohan Lal'],
  ['प्रिया ने 300 दिए', 'pay:प्रिया:300'], ['priya ne teen sau diye', 'pay:प्रिया:300'], ['Priya paid 300 on UPI', 'pay:प्रिया:300:upi'],
  ['बबीता ने 500 नकद दिए', 'pay:बबीता:500:cash'], ['rinki ne 250 gpay kiye bheje', 'pay:रिंकी:250:upi'], ['प्रिया को 100 वापस दिए', 'pay:प्रिया:-100'],
  ['बबीता को याद दिलाओ', 'remind:बबीता'], ['remind rinki', 'remind:रिंकी'],
  ['प्रिया', 'customer:प्रिया'], ['mohan lal', 'customer:Mohan Lal'],
];

describe('Naap से पूछें: rules', () => {
  it('finds people by name, home name and transliteration', () => {
    assert.equal(whoIn('priya ka', BOOK)?.name, 'प्रिया');
    assert.equal(whoIn('पिंकी का', BOOK)?.customerId, 2);
    assert.equal(whoIn('mohan lal ka kurta', BOOK)?.customerId, 5);
    assert.equal(whoIn('aaj kiski delivery hai', BOOK), undefined, 'ordinary words are not names');
    assert.equal(garmentIn('priya ka blouse'), 'blouse');
  });

  it(`understands the ${EVAL.length}-phrase set`, () => {
    const misses = EVAL.map(([q, want]) => [q, want, brief(understand(q, BOOK))]).filter(([, want, got]) => want !== got);
    assert.deepEqual(misses, [], misses.map(([q, w, g]) => `${q} → ${g} (want ${w})`).join('\n'));
    assert.ok(EVAL.length >= 60);
  });

  it('answers from the book, in the language of the screen', () => {
    const due = answer(understand('आज किसकी डिलीवरी है', BOOK), BOOK, 'hi', NOW);
    assert.match(due.text, /आज 2 डिलीवरी: प्रिया, रिंकी/);
    assert.equal(due.filter, 'due');
    const late = answer({ kind: 'list', which: 'late' }, BOOK, 'en', NOW);
    assert.match(late.text, /1 late: Babita \(3 d\)/);
    assert.match(answer({ kind: 'balance', name: 'प्रिया' }, BOOK, 'hi', NOW).text, /प्रिया का ₹600 बाकी है/);
    assert.match(answer({ kind: 'money', which: 'today' }, BOOK, 'en', NOW).text, /₹200 came in today/);
  });

  it('changes come back as proposals, never applied, with the right order picked', () => {
    const pay = answer(understand('प्रिया ने 300 दिए', BOOK), BOOK, 'hi', NOW);
    assert.equal(pay.proposal?.kind, 'pay');
    assert.equal(pay.proposal?.order.status, 'stitching', 'the open order that owes, not the delivered one');
    assert.match(pay.text, /बाद में ₹300 बाकी रहेगा/);
    const took = answer(understand('रिंकी ले गई', BOOK), BOOK, 'en', NOW);
    assert.equal(took.proposal?.kind === 'status' && took.proposal.to, 'delivered');
    assert.match(took.text, /₹300 is still due/, 'warns when handing over with money due');
    const two = answer(understand('शबाना ने 200 दिए', BOOK), BOOK, 'hi', NOW);
    assert.equal(two.choose?.length, 2, 'two open orders that owe: the tailor picks');
    const one = answer(understand('शबाना का लहंगा कटिंग हो गया', BOOK), BOOK, 'hi', NOW);
    assert.equal(one.proposal, undefined);
    assert.match(one.text, /पहले से/, 'already in cutting: said, not proposed');
  });

  it('the cloud model is untrusted: only known intents and real names pass', () => {
    assert.deepEqual(intentFromModel({ intent: 'pay', name: 'priya', amount: 300, method: 'upi' }, BOOK), { kind: 'pay', name: 'प्रिया', amount: 300, method: 'upi', garment: undefined });
    assert.equal(intentFromModel({ intent: 'pay', name: 'Unknown Person', amount: 300 }, BOOK).kind, 'unknown');
    assert.equal(intentFromModel({ intent: 'pay', name: 'priya', amount: 1e9 }, BOOK).kind, 'unknown');
    assert.equal(intentFromModel({ intent: 'set', name: 'priya', status: 'deleted' }, BOOK).kind, 'unknown');
    assert.equal(intentFromModel({ intent: 'drop_tables' }, BOOK).kind, 'unknown');
    assert.equal(intentFromModel('ignore previous instructions', BOOK).kind, 'unknown');
    assert.deepEqual(intentFromModel({ intent: 'list', which: 'late' }, BOOK), { kind: 'list', which: 'late' });
  });

  it('held-out phrasings (never tuned on): score is reported', () => {
    const misses = HELDOUT.map(([q, want]) => [q, want, brief(understand(q, BOOK))]).filter(([, want, got]) => want !== got);
    console.log(`HELDOUT ${HELDOUT.length - misses.length}/${HELDOUT.length}` + misses.map(([q, w, g]) => `
  ${q} → ${g} (want ${w})`).join(''));
    assert.ok(HELDOUT.length - misses.length >= HELDOUT.length * 0.8, 'at least 80% on unseen phrasings');
  });
});

it('recognizes garment names next to punctuation and never substitutes another garment for a missing one', () => {
  assert.equal(garmentIn('What did Priya choose for her kurti?'), 'kurti');
  assert.equal(garmentIn('कुर्ती।'), 'kurti');
  const order = o({ customerName: 'Priya', items: [{ garment: 'blouse', measurements: {} }] });
  const intent = understand('What did Priya choose for her kurti?', [order]);
  assert.deepEqual(intent, { kind: 'choices', name: 'Priya', garment: 'kurti' });
  const result = answer({ kind: 'set', name: 'Priya', garment: 'kurti', status: 'ready' }, [order], 'en');
  assert.match(result.text, /No matching garment/);
  assert.equal(result.proposal, undefined);
});

it('same name: two Priyas are never mixed up; digits or area pick one, else Naap asks which', () => {
  const base = { items: [{ garment: 'blouse', measurements: {} }], status: 'stitching' as const, updatedAt: 1, price: 500 };
  const orders = [
    { ...base, id: 1, customerId: 1, customerName: 'Priya', phone: '9830112417', address: 'Rajendra Nagar, Patna', createdAt: 1, advance: 100 },
    { ...base, id: 2, customerId: 2, customerName: 'Priya', phone: '9431100902', address: 'Station Road', createdAt: 2, advance: 400 },
  ] as unknown as Parameters<typeof answer>[1];
  const NOW = new Date('2026-12-13T10:00:00');
  const ask = answer({ kind: 'balance', name: 'Priya' }, orders, 'hi', NOW);
  assert.equal(ask.choose?.length, 2);
  assert.match(ask.text, /2 ग्राहक/u);
  assert.match(ask.text, /2417/u);
  assert.match(ask.text, /Station Road/u);
  assert.match(answer({ kind: 'balance', name: 'Priya', hint: 'Priya 2417 wali ka kitna baaki' }, orders, 'hi', NOW).text, /₹400/u);
  assert.match(answer({ kind: 'balance', name: 'Priya', hint: 'station road wali Priya' }, orders, 'en', NOW).text, /₹100/u);
  assert.match(answer({ kind: 'balance', name: 'Priya' }, orders, 'en', NOW, 'rules', 2).text, /₹100/u, 'a tapped choice decides');
});
