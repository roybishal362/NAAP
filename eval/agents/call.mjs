// End-to-end call test: the LIVE agents (api/ai/_agents.js) + the phone's real checker, call plan and reply check
// (src/agents/*.ts) + the app's real slip engine (Conversation / applyParse), with an in-memory book. Each scripted
// call is scored against the slip a careful tailor would have at the end. Local only (eval/ never deploys); synthetic
// sentences only (never the private recordings in eval/real/). Prints no secrets.
//   node eval/agents/call.mjs            all calls
//   node eval/agents/call.mjs B          one call
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { keysFrom } from '../../api/ai/_llm.js';
import { fastAnswer, fastMeasures } from '../../src/agents/fast.ts';
import { runAgents, writeReply } from '../../api/ai/_agents.js';
import { check } from '../../src/agents/checker.ts';
import { applyTurn } from '../../src/agents/turn.ts';
import { fillName, newCall } from '../../src/agents/plan.ts';
import { safeReply } from '../../src/agents/pipeline.ts';
import { DEFAULT_RATES } from '../../src/agents/rateCard.ts';
import { Conversation } from '../../src/lib/conversation.ts';
import { emptyDraft } from '../../src/lib/draft.ts';
import { resolveFittingCustomer } from '../../src/lib/fittingMemory.ts';
import { nameKey } from '../../src/lib/translit.ts';
import { answer } from '../../src/lib/ask.ts';

const env = parseEnv(readFileSync(new URL('../../.env', import.meta.url), 'utf8'));
// Which accounts to test on: NAAP_EVAL_KEYS=4,5,6 (default 1,2). Account 3 is never used: it is kept for the demo.
const allowed = new Set((process.env.NAAP_EVAL_KEYS || '1,2').split(',').map(x => x.trim()).filter(x => x !== '3'));
const keys = keysFrom(n => allowed.has(n === 'GROQ_API_KEY' ? '1' : n.slice('GROQ_API_KEY_'.length)) ? env[n]?.trim() : '');
console.log('accounts:', [...allowed].join(','), '· keys found:', keys.groq.length);
const GAP = Number(process.env.NAAP_EVAL_GAP_MS || 0);
const TODAY = '2026-12-13';
const customer = (id, name, phone, extra = {}) => ({ id, name, key: nameKey(name), phone, createdAt: 0, ...extra });
const BOOK = {
  customers: [customer(1, 'Meera', '9830012345', { homeName: 'Salt Lake' }), customer(2, 'Meera', '9874400001', { address: 'Behala' }), customer(3, 'Rekha', '9830055555')],
  orders: [{ id: 7, customerId: 1, customerName: 'Meera', items: [{ garment: 'blouse', measurements: { chest: 34 } }], price: 400, advance: 100, status: 'stitching', delivery: '2026-12-18', createdAt: Date.parse('2026-12-01'), updatedAt: 0 },
    // Saturday 19 Dec is already full (3 orders in the wedding season): call F bargains around it
    ...[8, 9, 10].map(id => ({ id, customerId: 99, customerName: 'Other', items: [{ garment: 'blouse', measurements: {} }], price: 350, advance: 0, status: 'stitching', delivery: '2026-12-19', createdAt: Date.parse('2026-12-05'), updatedAt: 0 }))],
};

const CALLS = {
  A: { title: 'New blouse customer (the demo flow, with small talk and design first)', lines: [
    'namaste, aaj Seema ji ka blouse banana hai',
    '98301 23456',
    'kapda unka apna hai, silk ka',
    'lambai chaudah, chhati chhattis, kamar battis',
    'aap baithiye didi, chai lenge?',
    'front neck pan gola chahiye, princess cut',
    'kandha saadhe chaudah, mudda solah',
    'baju dus, baju gola gyarah',
    'aage gala saat, peeche gala aath',
    'peeche dori, baju kohni tak, cup nahi lagana',
    'haan theek hai',
    '200 advance diya hai',
    'Friday tak de dena',
    'haan pakka',
    'nahi bas itna hi',
  ], expect: {
    customerName: 'Seema', phone: '9830123456', delivery: '2026-12-18', price: 400, advance: 200, saved: true,
    items: { blouse: { m: { length: 14, chest: 36, waist: 32, shoulder: 14.5, armhole: 16, sleeve_length: 10, sleeve_round: 11, neck_front: 7, neck_back: 8 },
      r: { neckShape: 'paan', bodiceCut: 'princess', backStyle: 'dori', sleeve: 'elbow', cups: 'no', fabric: 'silk' } } },
  } },
  B: { title: 'Blazer + trousers, off-script', lines: [
    'Rahul ji ka blazer aur pant banana hai',
    'number abhi nahi hai',
    'kapda dukan se, navy blue wool, teen meter',
    'chest 40, kamar 34, hip 39, kandha 18, baju 25',
    'sleeve round 14, lambai 30, gala 16, mudda 19',
    'single breasted, do button, notch lapel, side vent, flap pocket, astar lagana hai',
    'ab pant ka naap: kamar 34, hip 40, lambai 41, inseam 31',
    'jangh 24, ghutna 18, mohri 15, rise 11',
    'pant slim fit, bina pleat',
    'dono ka milake 3100 rupay',
    '1000 advance mila',
    '20 tarikh tak chahiye',
    'haan',
    'bas',
  ], expect: {
    customerName: 'Rahul', price: 3100, advance: 1000, delivery: '2026-12-20', saved: true,
    items: {
      coat: { m: { chest: 40, waist: 34, hip: 39, shoulder: 18, sleeve_length: 25, sleeve_round: 14, length: 30, neck: 16, armhole: 19 },
        r: { breasted: 'single', buttons: 'two', collarStyle: 'notch', vents: 'side', pockets: 'flap', lining: 'yes', fabric: 'wool' } },
      pant: { m: { waist: 34, hip: 40, length: 41, inseam: 31, thigh: 24, knee: 18, bottom: 15, rise: 11 }, r: { fit: 'slim', pleats: 'flat' } },
    },
  } },
  I: { title: 'Mentor-round demo: blazer only, about 2 minutes', lines: [
    'Arjun ji ka blazer banana hai',
    'number abhi nahi hai',
    'kapda dukan se, navy blue wool, teen meter',
    'chest 40, kamar 34, hip 39, kandha 18, baju 25',
    'sleeve round 14, lambai 30, gala 16, mudda 19',
    'single breasted, do button, notch lapel, side vent, flap pocket, astar lagana hai',
    '2500 rupay, 1000 advance mila',
    '20 tarikh tak chahiye',
    'nahi bas itna hi',
  ], expect: {
    customerName: 'Arjun', price: 2500, advance: 1000, delivery: '2026-12-20', saved: true,
    items: {
      coat: { m: { chest: 40, waist: 34, hip: 39, shoulder: 18, sleeve_length: 25, sleeve_round: 14, length: 30, neck: 16, armhole: 19 },
        r: { breasted: 'single', buttons: 'two', collarStyle: 'notch', vents: 'side', pockets: 'flap', lining: 'yes', fabric: 'wool' } },
    },
  } },
  C: { title: 'Book question at the start of a call', lines: ['Meera ji ka kitna baaki hai'], expect: { book: 'balance' } },
  D: { title: 'Two customers named Meera', lines: ['aaj Meera ji ka blouse banana hai'], expect: { identityAsked: true, customerName: 'Meera' } },
  E: { title: 'Returning customer, kurti + salwar (no phone question: she is in the book)', lines: [
    'Rekha ji aayi hain, kurti aur salwar banana hai',
    'kapda unka apna hai, cotton',
    'kurti: lambai chaalis, chhati chhattis, kamar battis, hip chaalis, kandha pandrah',
    'mudda satrah, baju atharah, baju gola barah, aage gala saat, peeche gala chhe',
    'gol gala, baju teen chauthai, seedha cut',
    'salwar: lambai adtees, kamar tees, hip bayalis, mohri chaudah',
    'naada dalna',
    'haan',
    '500 advance diya',
    'agle shukravar tak',
    'haan pakka',
    'nahi bas',
  ], expect: {
    customerName: 'Rekha', phone: '9830055555', price: 750, advance: 500, delivery: '2026-12-18', saved: true,
    items: {
      kurti: { m: { length: 40, chest: 36, waist: 32, hip: 40, shoulder: 15, armhole: 17, sleeve_length: 18, sleeve_round: 12, neck_front: 7, neck_back: 6 }, r: { neckShape: 'round', sleeve: 'threeQuarter', bodiceCut: 'straight', fabric: 'cotton' } },
      salwar: { m: { length: 38, waist: 30, hip: 42, bottom: 14 }, r: { waistband: 'drawstring' } },
    },
  } },
  F: { title: 'Date bargaining: the asked day is full, Naap offers the next free day', lines: [
    'Kavita ji ka blouse, number 98311 22334',
    'dukan ka kapda, silk',
    'lambai pandrah, chhati chauntees, kamar tees, kandha chaudah, mudda pandrah',
    'baju nau, baju gola gyarah, aage gala saadhe chhe, peeche gala aath',
    'sada cut, gol gala, peeche plain, baju chhoti, cup nahi',
    'haan',
    '200 advance',
    'shanivar tak chahiye',
    'theek hai, wahi kar do',
    'nahi bas',
  ], expect: {
    customerName: 'Kavita', phone: '9831122334', price: 350, advance: 200, delivery: '2026-12-20', saved: true,
    items: { blouse: { m: { length: 15, chest: 34, waist: 30, shoulder: 14, armhole: 15, sleeve_length: 9, sleeve_round: 11, neck_front: 6.5, neck_back: 8 },
      r: { bodiceCut: 'darts', neckShape: 'round', backStyle: 'plain', sleeve: 'short', cups: 'no', fabric: 'silk' } } },
  } },
  G: { title: 'A noisy shop: phone calls and family chat in between (nothing of it may be written)', lines: [
    'haan hello, haan main dukaan pe hoon, baad mein call karti hoon',
    'Sunita ji ka blouse banana hai',
    '98765 43210',
    'beta khana kha lo, phir padhai karna',
    'unka apna kapda hai, georgette',
    'lambai chaudah, chhati chhattis, kamar battis, kandha chaudah, mudda pandrah',
    'TV ki awaaz kam karo zara',
    'baju das, baju gola gyarah, aage gala saat, peeche gala nau',
    'princess cut, paan gala, peeche dori, baju kohni tak, cup lagana hai, dukan wale',
    'haan',
    '300 advance',
    'parso tak',
    'nahi, bas',
  ], expect: {
    customerName: 'Sunita', phone: '9876543210', price: 480, advance: 300, delivery: '2026-12-15', saved: true,
    items: { blouse: { m: { length: 14, chest: 36, waist: 32, shoulder: 14, armhole: 15, sleeve_length: 10, sleeve_round: 11, neck_front: 7, neck_back: 9 },
      r: { bodiceCut: 'princess', neckShape: 'paan', backStyle: 'dori', sleeve: 'elbow', cups: 'yes', fabric: 'georgette' } } },
  } },
  H: { title: 'Corrections: a changed value, undo, and "1 inch badhao"', lines: [
    'Pinky ji ka blouse, number 98300 11111',
    'lambai chaudah, chhati chhattis',
    'nahi nahi, chhati adtees',
    'kamar tees',
    'galat likha, hatao',
    'kamar iktees',
    'kamar ek inch badhao',
  ], expect: { customerName: 'Pinky', phone: '9830011111', items: { blouse: { m: { length: 14, chest: 38, waist: 32 } } } } },
};

function slipLine(d) {
  const items = d.items.map(i => `${i.garment ?? '?'}{${Object.entries(i.measurements).map(([k, v]) => k + ':' + v).join(' ')}}${i.requirements ? '[' + Object.entries(i.requirements).map(([k, v]) => k + '=' + v).join(' ') + ']' : ''}`).join(' + ');
  return `${d.customerName ?? '-'}${d.customerId ? '#' + d.customerId : ''} ${d.phone ?? ''} | ${items} | ₹${d.price ?? '-'} adv ${d.advance ?? '-'} | ${d.delivery ?? '-'}`;
}

function score(d, saved, extra, expect) {
  const checks = [];
  const eq = (label, got, want) => checks.push([label, JSON.stringify(got) === JSON.stringify(want), got, want]);
  for (const k of ['customerName', 'phone', 'price', 'advance', 'delivery']) if (k in expect) eq(k, d[k], expect[k]);
  if ('saved' in expect) eq('saved', saved, expect.saved);
  if ('book' in expect) eq('book', extra.book, expect.book);
  if ('identityAsked' in expect) eq('identityAsked', extra.identityAsked, expect.identityAsked);
  for (const [g, want] of Object.entries(expect.items ?? {})) {
    const it = d.items.find(i => i.garment === g);
    for (const [k, v] of Object.entries(want.m)) eq(`${g}.${k}`, it?.measurements[k], v);
    for (const [k, v] of Object.entries(want.r ?? {})) eq(`${g}.${k}`, it?.requirements?.[k], v);
  }
  return checks;
}

const which = process.argv[2] ? process.argv[2].split(',') : Object.keys(CALLS);
const latency = [], all = [];
let own = 0, lines = 0, fallbacks = 0, busy = 0;
for (const id of which) {
  const call = CALLS[id];
  console.log(`\n████ Call ${id}: ${call.title}`);
  const conv = new Conversation('hi'), s = newCall();
  let d = emptyDraft(), last = 'नमस्ते जी! बताइए, आज किसका नाप लेना है?', saved = false;
  s.asked.who = 1; s.lastAsk = 'who';
  s.transcript.push({ t: '10:00', who: 'naap', text: last });
  const extra = {};
  for (const text of call.lines) {
    // a real shop's pace (she speaks, Naap answers aloud); 0 for a quick run. Keeps the test inside Groq's tokens/minute.
    await new Promise(res => setTimeout(res, Number(process.env.PAUSE_MS ?? 0)));
    if (GAP) await new Promise(r => setTimeout(r, GAP));   // a tailor's pace between sentences
    const t0 = Date.now();
    s.transcript.push({ t: '10:01', who: 'shop', text });
    const run = fastMeasures(text) ?? fastAnswer(text, s.lastAsk, s.pending?.kind) ?? await runAgents({ q: text, asked: last, turns: s.transcript.slice(-5, -1), garment: d.items[d.active]?.garment ?? null, garments: d.items.map(i => i.garment).filter(Boolean), today: TODAY, lang: 'hi' }, keys);
    const tAgents = Date.now() - t0;
    console.log(`\n  🧵 "${text}"`);
    if (!run.route) { fallbacks++; console.log(`     ✖ agents failed → rules engine (${run.trace.map(x => (x.tried ?? []).join(' | ')).join(' ; ').slice(0, 200)})`); continue; }
    console.log(`     route: ${run.route.visit}${run.route.garment ? ' · ' + run.route.garment : ''}${run.route.control !== 'none' ? ' · ' + run.route.control : ''}${run.route.small_talk ? ' · small talk' : ''} → ${run.route.parts.map(p => p.agent + '("' + p.text + '")').join(', ') || '—'}`);
    const checked = check(run, text, d, TODAY, 'hi');
    let who;
    if (checked.customer?.name) {
      const r = resolveFittingCustomer(BOOK.customers, { customerName: checked.customer.name, phone: checked.phone });
      who = { customer: r.customer, candidates: r.choose ? r.candidates : undefined };
    }
    const out = applyTurn({ checked, draft: d, state: s, conv, lang: 'hi', card: DEFAULT_RATES, due: day => BOOK.orders.filter(o => o.delivery === day).length, who });
    d = out.draft;
    if (out.identityAsked) extra.identityAsked = true;
    if (checked.rejected.length) console.log(`     checker refused: ${checked.rejected.join('; ')}`);
    let say = '', tReply = 0, replyBy, replyTried = [];
    if (out.action === 'book' && out.book) {
      extra.book = out.book.action;
      const intent = out.book.action === 'balance' ? { kind: 'balance', name: out.book.name.replace(/\s*ji$/i, '') } : { kind: 'unknown' };
      say = answer(intent, BOOK.orders, 'hi', new Date(TODAY + 'T10:00:00')).text;
    } else if (out.action === 'silent') say = '(quiet: small talk)';
    else if (out.action === 'save') {
      saved = true;
      const t1 = Date.now();
      const r = await writeReply(out.facts, 'hi', last, keys).catch(e => { replyTried = e.tried ?? ['failed']; return undefined; });
      replyBy = r?.trace?.by?.model; if (r?.trace?.tried?.length) replyTried = r.trace.tried;
      tReply = Date.now() - t1;
      say = '[SAVED] ' + fillName(safeReply(r, out.facts, 'hi'), d.customerName, 'hi');
    } else if (out.facts.done.length || out.facts.ask || out.facts.warn || out.facts.steer) {
      const t1 = Date.now();
      const r = out.facts.close ? undefined : await writeReply(out.facts, 'hi', last, keys).catch(e => { replyTried = e.tried ?? ['failed']; return undefined; });
      replyBy = r?.trace?.by?.model; if (r?.trace?.tried?.length) replyTried = r.trace.tried;
      tReply = Date.now() - t1;
      const line = safeReply(r, out.facts, 'hi');
      const theirs = r && [r.ack, r.question].filter(Boolean).join(' ');
      if (r) lines++; if (r && line.replace(/[।.]/gu, '') === theirs.replace(/[।.]/gu, '')) own++;
      say = fillName(line, d.customerName, 'hi');
      last = say;
    }
    s.transcript.push({ t: '10:01', who: 'naap', text: say });
    latency.push(tAgents + tReply);
    console.log(`     slip: ${slipLine(d)}`);
    console.log(`     Naap: ${say}`);
    const short = m => /120b/.test(m) ? '120b' : /20b/.test(m) ? '20b' : /qwen/.test(m) ? 'qwen' : /gemini/.test(m) ? 'gem' : m;
    console.log(`     ⏱ agents ${tAgents} ms (${run.trace.map(x => x.agent[0].toUpperCase() + ':' + x.ms + (x.failed ? '✖' : '') + (x.by ? '/' + short(x.by.model) : '')).join(' ')}) + reply ${tReply} ms${replyBy ? '/' + short(replyBy) : ''}`);
    for (const x of [...run.trace, ...(replyTried.length ? [{ agent: 'reply', tried: replyTried }] : [])]) if (x.tried?.length) { busy += x.tried.filter(t => / 429/.test(t)).length; console.log(`     ⚠ ${x.agent} tried: ${x.tried.join(' | ').slice(0, 300)}`); }
  }
  const checks = score(d, saved, extra, call.expect);
  const pass = checks.filter(c => c[1]).length;
  all.push([id, pass, checks.length]);
  for (const [label, ok, got, want] of checks) if (!ok) console.log(`  ✖ ${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  console.log(`  ══ Call ${id}: ${pass}/${checks.length} slip checks correct`);
}
latency.sort((a, b) => a - b);
const pct = p => latency[Math.min(latency.length - 1, Math.floor(p * latency.length))];
console.log(`\nSUMMARY ${all.map(([id, p, n]) => `${id} ${p}/${n}`).join(' · ')} | turns ${latency.length}, p50 ${pct(0.5)} ms, p95 ${pct(0.95)} ms (agents + reply, before voice) | fallbacks ${fallbacks} | 429s ${busy} | reply in agent's own words ${own}/${lines}`);
