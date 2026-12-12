// Orchestrator eval: routing every sentence (agents, garments, yes/no/undo, small talk, visit type, answers to Naap's
// question). Each model alone, exact production prompt + input + clean-up (specFor / userOf / normalizeRoute).
// Synthetic sentences only. Local only.   node eval/agents/orchestrator.mjs [models]
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { callAgent, keysFrom } from '../../api/ai/_llm.js';
import { normalizeRoute, specFor, userOf } from '../../api/ai/_agents.js';

const env = parseEnv(readFileSync(new URL('../../.env', import.meta.url), 'utf8'));
const keys = keysFrom(n => env[n]?.trim());
const MODELS = process.argv[2] ? process.argv[2].split(',') : ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b'];
const HELLO = 'नमस्ते जी! बताइए, आज किसका नाप लेना है?';

// [sentence, Naap's last question, garment on the slip, expected, in the prompt's examples?]
// expected: agents = exact set of agents routed (array of alternatives allowed via `agentsAny`), control, small_talk,
// garments (in order), visit, answers. Only the fields given are scored.
const CASES = [
  ['namaste, aaj Seema ji ka blouse banana hai', HELLO, null, { agents: ['customer'], garments: ['blouse'], control: 'none', small_talk: false }],
  ['98301 23456', 'Seema जी का फ़ोन नंबर बता दीजिए?', 'blouse', { agents: ['customer'], answers: true }],
  ['kapda unka apna hai, silk ka', 'कपड़ा ग्राहक का है या दुकान से?', 'blouse', { agents: ['design'], answers: true }],
  ['lambai chaudah, chhati chhattis, kamar battis', 'लंबाई कितना?', 'blouse', { agents: ['measurement'] }],
  ['aap baithiye didi, chai lenge?', 'कंधा कितना?', 'blouse', { agents: [], small_talk: true }, true],
  ['front neck pan gola chahiye, princess cut', 'कंधा कितना?', 'blouse', { agents: ['design'] }],
  ['haan theek hai', 'रेट कार्ड से ₹400 बनता है। यही लिख दूँ?', 'blouse', { agents: [], control: 'yes' }],
  ['200 advance diya hai', 'एडवांस कितना मिला?', 'blouse', { agents: ['billing'], answers: true }],
  ['Friday tak de dena', 'कब तक चाहिए?', 'blouse', { agents: ['billing'], answers: true }],
  ['nahi bas itna hi', 'और कुछ बनवाना है?', 'blouse', { agents: [], controlAny: ['no', 'done'] }],
  ['Meera ji ka kitna baaki hai', HELLO, null, { agents: ['book'], visit: 'question' }, true],
  ['galat likha, hatao', 'कमर कितना?', 'blouse', { agents: [], control: 'undo' }],
  ['phir se bolo', 'कमर कितना?', 'blouse', { agents: [], control: 'repeat' }],
  ['solah', 'मुड्ढा कितना?', 'blouse', { agents: ['measurement'], answers: true, partHas: /mud|मुड्/i }, true],
  ['Rahul ji ka blazer aur pant banana hai', HELLO, null, { agents: ['customer'], garments: ['coat', 'pant'] }],
  ['Rekha ji ka blouse ready ho gaya, unko bata do', HELLO, null, { agents: ['book'] }],
  ['kamar ek inch badhao', 'आगे का गला कितना?', 'blouse', { agents: ['measurement'] }],
  ['pichli baar wala naap hi lagana', HELLO, 'blouse', { agents: ['measurement'] }],
  ['haan, ek kurti bhi banani hai', 'और कुछ बनवाना है?', 'blouse', { garments: ['kurti'], controlAny: ['yes', 'more', 'none'] }],
  ['ek minute, phone aa raha hai', 'कमर कितना?', 'blouse', { agents: [], small_talk: true }],
  ['Sharma ji ka order kab tak ready hoga', HELLO, null, { agents: ['book'], visit: 'question' }],
  ['3 latkan lagana aur peeche dori', 'बाजू कितनी? छोटी, कोहनी तक या पूरी?', 'blouse', { agents: ['design'] }],
  ['dono ka milake 3100 rupay', 'पैंट: मोहरी मोड़नी है?', 'pant', { agents: ['billing'] }],
  ['baad mein batati hoon', 'Seema जी का फ़ोन नंबर बता दीजिए?', 'blouse', { agents: [], control: 'skip' }],
  ['nayi customer hain, naam Priya, number 98741 00001', HELLO, null, { agents: ['customer'] }],
  ['Priya ji ka blouse, chhati 34, princess cut, Friday tak chahiye', HELLO, null, { agents: ['customer', 'measurement', 'design', 'billing'], garments: ['blouse'] }],
  ['nahi', 'शुक्रवार, 18 दिसंबर पक्का कर दूँ?', 'blouse', { agents: [], control: 'no' }],
  ['पीछे का गला आठ', 'पीछे का गला कितना?', 'blouse', { agents: ['measurement'], answers: true }],
  ['chhodo, aage chalo', 'कप लगाने हैं?', 'blouse', { agents: [], control: 'skip' }],
  ['ab pant ka naap: kamar 34, hip 40', 'पैंट: कमर कितना?', 'pant', { agents: ['measurement'], garments: ['pant'] }],
  ['nahi nahi, kamar tees', 'कंधा कितना?', 'blouse', { agents: ['measurement'] }],
  ['baju nau, aage gala saadhe chhe', 'बाजू कितना?', 'blouse', { agents: ['measurement'], garments: [] }],
];

const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
const results = {};
for (const model of MODELS) {
  const r = results[model] = { ok: 0, held: 0, ms: [], fails: 0, wrong: [], field: {} };
  for (const [q, asked, garment, want, inPrompt] of CASES) {
    await new Promise(res => setTimeout(res, Number(process.env.PAUSE_MS ?? 3000)));
    const t0 = Date.now();
    let route;
    try {
      const res = await callAgent({ keys, models: [model], ...specFor('orchestrator', [], '2026-12-13'), schemaName: 'route',
        user: userOf({ q, asked, turns: [], garment }), timeout: 6000, deadline: Date.now() + 9000 });
      route = normalizeRoute(res.out, q); r.ms.push(Date.now() - t0);
    } catch (e) { r.fails++; r.wrong.push(`${q} → ERROR ${(e.tried ?? []).join(' | ').slice(0, 140)}`); continue; }
    const agents = [...new Set(route.parts.map(p => p.agent))];
    const bad = [];
    if (want.agents && !same(agents, want.agents)) bad.push(`agents ${JSON.stringify(agents)}`);
    if (want.control && route.control !== want.control) bad.push(`control ${route.control}`);
    if (want.controlAny && !want.controlAny.includes(route.control)) bad.push(`control ${route.control}`);
    if (want.small_talk !== undefined && route.small_talk !== want.small_talk) bad.push(`small_talk ${route.small_talk}`);
    if (want.garments && JSON.stringify(route.garments) !== JSON.stringify(want.garments)) bad.push(`garments ${JSON.stringify(route.garments)}`);
    if (want.visit && route.visit !== want.visit) bad.push(`visit ${route.visit}`);
    if (want.answers !== undefined && route.answers_last_question !== want.answers) bad.push(`answers ${route.answers_last_question}`);
    if (want.partHas && !route.parts.some(p => want.partHas.test(p.text))) bad.push(`parts ${JSON.stringify(route.parts.map(p => p.text))}`);
    for (const b of bad) { const k = b.split(' ')[0]; r.field[k] = (r.field[k] ?? 0) + 1; }
    const ok = !bad.length;
    r.ok += ok; if (!inPrompt) r.held += ok;
    if (!ok) r.wrong.push(`${inPrompt ? '' : '[held] '}"${q}" → ${bad.join('; ')}`);
  }
}
const nHeld = CASES.filter(c => !c[4]).length;
for (const [model, r] of Object.entries(results)) {
  r.ms.sort((a, b) => a - b);
  console.log(`\n${model}: ${r.ok}/${CASES.length} (${Math.round(100 * r.ok / CASES.length)}%) · held-out ${r.held}/${nHeld} · errors ${r.fails} · p50 ${r.ms[Math.floor(r.ms.length / 2)]} ms, p95 ${r.ms[Math.min(r.ms.length - 1, Math.floor(r.ms.length * 0.95))]} ms · misses by field ${JSON.stringify(r.field)}`);
  for (const w of r.wrong) console.log('   ✖ ' + w);
}
