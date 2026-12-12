// Billing & dates agent eval: price, advance, lace, cups, rush and dates, scored AFTER the phone's checker (what would
// really reach the slip). Each model alone, exact production prompt (specFor). Synthetic sentences only. Local only.
//   node eval/agents/billing.mjs [models] [turns|noturns]
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { callAgent, keysFrom } from '../../api/ai/_llm.js';
import { specFor } from '../../api/ai/_agents.js';
import { check } from '../../src/agents/checker.ts';
import { emptyDraft } from '../../src/lib/draft.ts';

const env = parseEnv(readFileSync(new URL('../../.env', import.meta.url), 'utf8'));
const keys = keysFrom(n => env[n]?.trim());
const TODAY = '2026-12-13'; // Sunday
const MODELS = process.argv[2] ? process.argv[2].split(',') : ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b'];
const WITH_TURNS = process.argv[3] !== 'noturns';

// Earlier turns of a real call (the money is already on the slip): the agent must not repeat it.
const TURNS = [
  { t: '10:01', who: 'shop', text: 'dono ka milake 3100 rupay' },
  { t: '10:01', who: 'naap', text: 'सिलाई ₹3,100 लिख लिया। पैंट: मोहरी मोड़नी है?' },
  { t: '10:01', who: 'shop', text: '1000 advance mila' },
  { t: '10:01', who: 'naap', text: 'एडवांस ₹1,000 लिख लिया। कब तक चाहिए?' },
];
// [sentence, expected after the checker, held-out?]. delivery = the last live delivery date; trial likewise.
const CASES = [
  ['Friday tak de dena', { delivery: '2026-12-18' }],
  ['20 tarikh tak chahiye', { delivery: '2026-12-20' }],
  ['kal tak ho jayega?', { delivery: '2026-12-14' }],
  ['parso de dena', { delivery: '2026-12-15' }],
  ['ek hafte mein de dena', { delivery: '2026-12-20' }],
  ['5 January tak', { delivery: '2027-01-05' }],
  ['silai 400, advance 200 diya', { price: 400, advance: 200 }],
  ['500 rupay lagenge', { price: 500 }],
  ['300 de diye UPI se', { advance: 300, method: 'upi' }],
  ['lace ke 150 alag', { lace: 150 }],
  ['cup dukan se lagana', { cups: 'shop' }],
  ['jaldi chahiye, shaadi hai', { rush: true }],
  ['Diwali se pehle', { unclear: true }],
  ['15 tarikh ko trial, 20 ko delivery', { trial: '2026-12-15', delivery: '2026-12-20' }],
  ['kal nahi ho payega, parso le lena', { delivery: '2026-12-15' }],
  ['800 total, 300 advance cash mein', { price: 800, advance: 300, method: 'cash' }],
  // held out: wordings not in the prompt
  ['shukravar ko le jayengi', { delivery: '2026-12-18' }, true],
  ['saadhe teen sau lagenge', { price: 350 }, true],
  ['dedh hazaar lagega dono ka', { price: 1500 }, true],
  ['do hazaar advance diya', { advance: 2000 }, true],
  ['do hafte baad de dena', { delivery: '2026-12-27' }, true],
  ['teen din mein ho jayega', { delivery: '2026-12-16' }, true],
  ['cup wo khud layengi', { cups: 'customer' }, true],
  ['advance abhi nahi diya', {}, true],
  ['bees tarikh pakka', { delivery: '2026-12-20' }, true],
  ['budhvar tak urgent chahiye', { delivery: '2026-12-16', rush: true }, true],
];

const results = {};
for (const model of MODELS) {
  const r = results[model] = { ok: 0, held: 0, ms: [], fails: 0, wrong: [] };
  for (const [sentence, want, held] of CASES) {
    await new Promise(res => setTimeout(res, Number(process.env.PAUSE_MS ?? 3000))); // stay under Groq's 8k tokens/min per account
    const t0 = Date.now();
    let out;
    try {
      const res = await callAgent({ keys, models: [model], ...specFor('billing', [], TODAY), schemaName: 'billing',
        user: JSON.stringify({ text: sentence, whole_sentence: sentence, garment: 'blouse', recent_turns: WITH_TURNS ? TURNS : [] }), timeout: 6000, deadline: Date.now() + 9000 });
      out = res.out; r.ms.push(Date.now() - t0);
    } catch (e) { r.fails++; r.wrong.push(`${sentence} → ERROR ${(e.tried ?? []).join(' | ').slice(0, 140)}`); continue; }
    // the slip already holds the earlier money (as in the real call), so an echo is visible as a wrong value
    const slip = { ...emptyDraft(), price: 3100, advance: 1000 };
    const c = check({ route: { small_talk: false, visit: 'new_order', garment: null, garments: [], control: 'none', answers_last_question: true, parts: [{ agent: 'billing', text: sentence }] }, out: { billing: out }, trace: [] }, sentence, slip, TODAY, 'hi');
    const live = c.dates.filter(d => d.status !== 'declined');
    const got = {
      ...(c.price !== undefined ? { price: c.price } : {}), ...(c.advance !== undefined ? { advance: c.advance } : {}),
      ...(c.method && want.method ? { method: c.method } : {}), ...(c.laceAmount !== undefined ? { lace: c.laceAmount } : {}),
      ...(c.cupsFrom ? { cups: c.cupsFrom } : {}), ...(c.rush ? { rush: true } : {}),
      ...(live.filter(d => d.kind === 'delivery').at(-1) ? { delivery: live.filter(d => d.kind === 'delivery').at(-1).iso } : {}),
      ...(live.filter(d => d.kind === 'trial').at(-1) ? { trial: live.filter(d => d.kind === 'trial').at(-1).iso } : {}),
      ...(c.dateUnclear && !live.length ? { unclear: true } : {}),
    };
    const ok = JSON.stringify(Object.entries(got).sort()) === JSON.stringify(Object.entries(want).sort());
    r.ok += ok; if (held) r.held += ok;
    if (!ok) r.wrong.push(`${held ? '[held] ' : ''}${sentence} → got ${JSON.stringify(got)} want ${JSON.stringify(want)} | dates ${JSON.stringify((out.dates ?? []).map(d => [d.words, d.when, d.n, d.weekday, d.status, d.kind]))}`);
  }
}
const nHeld = CASES.filter(c => c[2]).length;
console.log(`\nbilling eval, recent turns ${WITH_TURNS ? 'ON (real call: money already on the slip)' : 'OFF'}`);
for (const [model, r] of Object.entries(results)) {
  r.ms.sort((a, b) => a - b);
  console.log(`\n${model}: ${r.ok}/${CASES.length} (${Math.round(100 * r.ok / CASES.length)}%) · held-out ${r.held}/${nHeld} · errors ${r.fails} · p50 ${r.ms[Math.floor(r.ms.length / 2)]} ms, p95 ${r.ms[Math.min(r.ms.length - 1, Math.floor(r.ms.length * 0.95))]} ms`);
  for (const w of r.wrong) console.log('   ✖ ' + w);
}
