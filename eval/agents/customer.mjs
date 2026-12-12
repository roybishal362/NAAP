// Customer agent eval: which model reads names best? Every model runs the exact production prompt and schema
// (specFor), one model at a time, on synthetic sentences (never the private recordings in eval/real/). Scored twice:
// the model's raw answer, and the name the phone's checker finally accepts (with its fallback). Local only.
//   node eval/agents/customer.mjs
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { callAgent, keysFrom } from '../../api/ai/_llm.js';
import { specFor } from '../../api/ai/_agents.js';
import { check, phoneFrom } from '../../src/agents/checker.ts';
import { skeleton } from '../../src/agents/names.ts';
import { emptyDraft } from '../../src/lib/draft.ts';

const env = parseEnv(readFileSync(new URL('../../.env', import.meta.url), 'utf8'));
const keys = keysFrom(n => env[n]?.trim());
const TODAY = '2026-12-13';
const MODELS = process.argv[2] ? process.argv[2].split(',') : ['qwen/qwen3.8-27b', 'openai/gpt-oss-20b', 'openai/gpt-oss-120b'];

// [sentence, the part the orchestrator routes to the customer agent, expected name (null = none), extra checks]
const CASES = [
  ['Rahul ji ka blazer aur pant banana hai', 'Rahul ji', 'Rahul'],
  ['aaj mera ji ka blouse banana hai', 'mera ji', 'Meera'],
  ['mera blouse banana hai', 'mera', null],
  ['Guddi ki mummy ka suit banana hai', 'Guddi ki mummy', 'Guddi ki mummy'],
  ['Sharma aunty aayi hain, kurti banegi', 'Sharma aunty', 'Sharma'],
  ['naya customer hai, naam Priya', 'naya customer hai, naam Priya', 'Priya', { status: 'new' }],
  ['Pooja di ka number 98301 23456', 'Pooja di ka number 98301 23456', 'Pooja', { phone: '9830123456' }],
  ['Salt Lake wali Meera ji ka blouse', 'Salt Lake wali Meera ji', 'Meera', { area: 'salt lake' }],
  ['unke liye ek kurti banani hai', 'unke liye', null],
  ['रेखा दी का ब्लाउज़ बनाना है', 'रेखा दी', 'रेखा'],
  ['Seema ji purani customer hain', 'Seema ji purani customer hain', 'Seema', { status: 'old' }],
  ['Anjali bhabhi ka lehenga', 'Anjali bhabhi', 'Anjali'],
  ['Verma sir ka coat', 'Verma sir', 'Verma'],
  ['Fatima ji ka salwar suit', 'Fatima ji', 'Fatima'],
  ['inka naap le lo', 'inka', null],
  ['Kavita madam station road wali', 'Kavita madam station road wali', 'Kavita', { area: 'station road' }],
  ['naam hai Sunita Devi, blouse banana hai', 'naam hai Sunita Devi', 'Sunita Devi'],
  ['Babli ki behen ka blouse', 'Babli ki behen', 'Babli ki behen'],
  ['Rohit bhaiya ka kurta pyjama', 'Rohit bhaiya', 'Rohit'],
  ['Neha ji ka phone 9874400001', 'Neha ji ka phone 9874400001', 'Neha', { phone: '9874400001' }],
  ['customer ka naam Arjun hai', 'customer ka naam Arjun hai', 'Arjun'],
  ['Lata aunty ka blouse, Behala se aayi hain', 'Lata aunty, Behala se aayi hain', 'Lata', { area: 'behala' }],
  ['apna blouse silwana hai', 'apna', null],
  ['puja ji ke liye do blouse', 'puja ji', 'Pooja'],
];
// HELD OUT: names and patterns that appear nowhere in the prompt (the honest score).
const HELD = [
  ['Deepa ji ka blouse aur petticoat', 'Deepa ji', 'Deepa'],
  ['Chhaya didi aayi hain', 'Chhaya didi', 'Chhaya'],
  ['Tinku ki nani ka blouse', 'Tinku ki nani', 'Tinku ki nani'],
  ['Mukherjee madam ka suit', 'Mukherjee madam', 'Mukherjee'],
  ['naam likho Rina Ghosh', 'naam likho Rina Ghosh', 'Rina Ghosh'],
  ['Aditi ji, number hai 99030 11223', 'Aditi ji, number hai 99030 11223', 'Aditi', { phone: '9903011223' }],
  ['Jadavpur wali Mithu di ka blouse', 'Jadavpur wali Mithu di', 'Mithu', { area: 'jadavpur' }],
  ['Gupta ji ki beti ka lehenga', 'Gupta ji ki beti', 'Gupta ki beti'],
  ['उनकी बेटी के लिए ब्लाउज़', 'उनकी बेटी के लिए', null],
  ['Sonu bhaiya ka safari suit', 'Sonu bhaiya', 'Sonu'],
  ['Mrs Banerjee ka blouse', 'Mrs Banerjee', 'Banerjee'],
  ['नया ग्राहक, नाम सरला', 'नया ग्राहक, नाम सरला', 'सरला', { status: 'new' }],
  ['pichhli baar wali Shabnam ji', 'pichhli baar wali Shabnam ji', 'Shabnam', { status: 'old' }],
  ['yeh blouse mera hai', 'mera', null],
  ['Malti ji ka order, Garia se', 'Malti ji, Garia se', 'Malti', { area: 'garia' }],
  ['Bulbul di ka number nau aath teen zero, ek do teen chaar paanch chhe', 'Bulbul di ka number nau aath teen zero, ek do teen chaar paanch chhe', 'Bulbul', { phone: '9830123456' }],
];
const ALL = [...CASES.map(c => [...c.slice(0, 3), c[3] ?? {}, false]), ...HELD.map(c => [...c.slice(0, 3), c[3] ?? {}, true])];

const sameName = (got, want) => {
  if (want === null) return !got;
  if (!got) return false;
  const a = got.toLowerCase().split(/\s+/).filter(w => !['ji', 'didi', 'di', 'aunty', 'bhabhi', 'sir', 'madam', 'bhaiya'].includes(w)).join(' ');
  return skeleton(a) === skeleton(want);
};

const results = {};
for (const model of MODELS) {
  const r = results[model] = { raw: 0, final: 0, held: 0, extra: 0, extraN: 0, ms: [], fails: 0, wrong: [] };
  for (const [sentence, part, want, extra, held] of ALL) {
    const t0 = Date.now();
    let out;
    try {
      const res = await callAgent({ keys, models: [model], ...specFor('customer', [], TODAY), schemaName: 'customer',
        user: JSON.stringify({ text: part, whole_sentence: sentence, garment: null }), timeout: 6000, deadline: Date.now() + 9000 });
      out = res.out;
      r.ms.push(Date.now() - t0);
    } catch (e) {
      r.fails++; r.wrong.push(`${sentence} → ERROR ${(e.tried ?? []).join(' | ').slice(0, 120)}`); continue;
    }
    const rawOk = sameName(out.name, want);
    const c = check({ route: { small_talk: false, visit: 'new_order', garment: null, garments: [], control: 'none', answers_last_question: false, parts: [{ agent: 'customer', text: part }] }, out: { customer: out }, trace: [] }, sentence, emptyDraft(), TODAY, 'hi');
    const finalOk = sameName(c.customer?.name, want);
    r.raw += rawOk; r.final += finalOk; if (held) r.held += finalOk;
    for (const [k, v] of Object.entries(extra)) {
      r.extraN++;
      const ok = k === 'phone' ? phoneFrom(out.phone_words) === v : k === 'area' ? (out.area ?? '').toLowerCase().includes(v) : out[k] === v;
      r.extra += ok;
      if (!ok) r.wrong.push(`${sentence} → ${k}: ${JSON.stringify(k === 'phone' ? out.phone_words : out[k])}`);
    }
    if (!finalOk || !rawOk) r.wrong.push(`${held ? '[held] ' : ''}${sentence} → model ${JSON.stringify(out.name)}${out.unclear ? ' (unclear)' : ''}, slip ${JSON.stringify(c.customer?.name ?? null)}, want ${JSON.stringify(want)}`);
  }
}
const pct = (a, n) => `${a}/${n} (${Math.round(100 * a / n)}%)`;
for (const [model, r] of Object.entries(results)) {
  r.ms.sort((a, b) => a - b);
  console.log(`\n${model}: model name ${pct(r.raw, ALL.length)} · slip name ${pct(r.final, ALL.length)} (held-out ${pct(r.held, HELD.length)}) · phone/area/status ${pct(r.extra, r.extraN)} · errors ${r.fails} · p50 ${r.ms[Math.floor(r.ms.length / 2)]} ms, p95 ${r.ms[Math.min(r.ms.length - 1, Math.floor(r.ms.length * 0.95))]} ms`);
  for (const w of r.wrong) console.log('   ✖ ' + w);
}
