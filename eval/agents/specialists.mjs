// Measurement and Design & Cloth agent evals, scored AFTER the phone's checker (what really reaches the slip).
// Each model alone, exact production prompt (specFor). Synthetic sentences only. Local only.
//   node eval/agents/specialists.mjs measurement|design [models]
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { callAgent, keysFrom } from '../../api/ai/_llm.js';
import { specFor } from '../../api/ai/_agents.js';
import { check } from '../../src/agents/checker.ts';
import { emptyDraft } from '../../src/lib/draft.ts';

const env = parseEnv(readFileSync(new URL('../../.env', import.meta.url), 'utf8'));
const keys = keysFrom(n => env[n]?.trim());
const ROLE = process.argv[2] ?? 'measurement';
const MODELS = process.argv[3] ? process.argv[3].split(',') : ['openai/gpt-oss-20b', 'openai/gpt-oss-120b', 'qwen/qwen3.8-27b'];

// [text, garment on the slip, slip measurements before, expected, held-out?]
const MEASURE_CASES = [
  ['lambai chaudah, chhati chhattis, kamar battis', 'blouse', {}, { m: { length: 14, chest: 36, waist: 32 } }],
  ['kandha saadhe chaudah, mudda solah', 'blouse', {}, { m: { shoulder: 14.5, armhole: 16 } }],
  ['baju dus, baju gola gyarah', 'blouse', {}, { m: { sleeve_length: 10, sleeve_round: 11 } }],
  ['aage gala saat, peeche gala aath', 'blouse', {}, { m: { neck_front: 7, neck_back: 8 } }],
  ['chest 40, kamar 34, hip 39, kandha 18, baju 25', 'coat', {}, { m: { chest: 40, waist: 34, hip: 39, shoulder: 18, sleeve_length: 25 } }],
  ['sleeve round 14, lambai 30, gala 16, mudda 19', 'coat', {}, { m: { sleeve_round: 14, length: 30, neck: 16, armhole: 19 } }],
  ['kamar 34, hip 40, lambai 41, inseam 31', 'pant', {}, { m: { waist: 34, hip: 40, length: 41, inseam: 31 } }],
  ['jangh 24, ghutna 18, mohri 15, rise 11', 'pant', {}, { m: { thigh: 24, knee: 18, bottom: 15, rise: 11 } }],
  ['kamar ek inch badhao', 'blouse', { waist: 32 }, { m: { waist: 33 } }],
  ['chhati do inch kam karo', 'blouse', { chest: 36 }, { m: { chest: 34 } }],
  ['pichla naap hi lagana', 'blouse', {}, { m: {}, repeat: true }],
  // held out
  ['सवा पंद्रह कंधा', 'blouse', {}, { m: { shoulder: 15.25 } }, true],
  ['पौने सोलह मुड्ढा', 'blouse', {}, { m: { armhole: 15.75 } }, true],
  ['slit aath inch', 'kurti', {}, { m: { slit: 8 } }, true],
  ['bust 34 waist 28 length 15', 'blouse', {}, { m: { chest: 34, waist: 28, length: 15 } }, true],
  ['hip chhattis, lambai chaalis, mohri satrah', 'salwar', {}, { m: { hip: 36, length: 40, bottom: 17 } }, true],
  ['shoulder saadhe pandrah, armhole saadhe solah', 'blouse', {}, { m: { shoulder: 15.5, armhole: 16.5 } }, true],
  ['collar pandrah, cuff nau', 'shirt', {}, { m: { collar: 15, cuff: 9 } }, true],
  ['kamar tees', 'blouse', {}, { m: { waist: 30 } }, true],
  ['gale ki gehrai aage 6, peeche 9', 'blouse', {}, { m: { neck_front: 6, neck_back: 9 } }, true],
  ['baju ki lambai aadha inch badha do', 'blouse', { sleeve_length: 10 }, { m: { sleeve_length: 10.5 } }, true],
  ['36 chhati, 30 kamar', 'kurti', {}, { m: { chest: 36, waist: 30 } }, true],
];
const DESIGN_CASES = [
  ['front neck pan gola chahiye, princess cut', 'blouse', {}, { r: { neckShape: 'paan', bodiceCut: 'princess' } }],
  ['peeche dori, baju kohni tak, cup nahi lagana', 'blouse', {}, { r: { backStyle: 'dori', sleeve: 'elbow', cups: 'no' } }],
  ['kapda unka apna hai, silk ka', 'blouse', {}, { r: { fabric: 'silk' } }],
  ['single breasted, do button, notch lapel, side vent, flap pocket, astar lagana hai', 'coat', {}, { r: { breasted: 'single', buttons: 'two', collarStyle: 'notch', vents: 'side', pockets: 'flap', lining: 'yes' } }],
  ['pant slim fit, bina pleat', 'pant', {}, { r: { fit: 'slim', pleats: 'flat' } }],
  ['3 latkan lagana', 'blouse', {}, { r: { latkan: 'yes' }, latkan: 3 }],
  ['pichli baar jaisa design', 'blouse', {}, { r: {}, same: true }],
  // held out
  ['gala square, peeche U shape', 'blouse', {}, { r: { neckShape: 'square', backStyle: 'u' } }, true],
  ['baju puri, astar ke saath', 'blouse', {}, { r: { sleeve: 'full', lining: 'yes' } }, true],
  ['double breasted, peak lapel, teen button', 'coat', {}, { r: { breasted: 'double', collarStyle: 'peak', buttons: 'three' } }, true],
  ['jetted pocket, vent nahi chahiye', 'coat', {}, { r: { pockets: 'jetted', vents: 'none' } }, true],
  ['kamar mein elastic dalna', 'salwar', {}, { r: { waistband: 'elastic' } }, true],
  ['mohri modni hai', 'pant', {}, { r: { turnUp: 'yes' } }, true],
  ['dukan ka cotton, do meter', 'kurti', {}, { r: { fabric: 'cotton' } }, true],
  ['sada blouse, gol gala', 'blouse', {}, { r: { bodiceCut: 'darts', neckShape: 'round' } }, true],
  ['sleeveless, boat neck', 'blouse', {}, { r: { sleeve: 'sleeveless', neckShape: 'boat' } }, true],
  ['regular fitting, do pleat wali', 'pant', {}, { r: { fit: 'regular', pleats: 'double' } }, true],
  ['cup lagane hain', 'blouse', {}, { r: { cups: 'yes' } }, true],
];
const CASES = ROLE === 'design' ? DESIGN_CASES : MEASURE_CASES;

const results = {};
for (const model of MODELS) {
  const r = results[model] = { ok: 0, held: 0, ms: [], fails: 0, wrong: [] };
  for (const [text, garment, before, want, held] of CASES) {
    await new Promise(res => setTimeout(res, Number(process.env.PAUSE_MS ?? 2500)));
    const t0 = Date.now();
    let out;
    try {
      const res = await callAgent({ keys, models: [model], ...specFor(ROLE, [garment], '2026-12-13'), schemaName: ROLE,
        user: JSON.stringify({ text, whole_sentence: text, garment }), timeout: 6000, deadline: Date.now() + 9000 });
      out = res.out; r.ms.push(Date.now() - t0);
    } catch (e) { r.fails++; r.wrong.push(`${text} → ERROR ${(e.tried ?? []).join(' | ').slice(0, 140)}`); continue; }
    const slip = { ...emptyDraft(), items: [{ garment, measurements: { ...before } }] };
    const c = check({ route: { small_talk: false, visit: 'new_order', garment: null, garments: [], control: 'none', answers_last_question: false, parts: [{ agent: ROLE, text }] }, out: { [ROLE]: out }, trace: [] }, text, slip, '2026-12-13', 'hi');
    const m = Object.assign({}, ...c.writes.map(w => w.result.items[0].measurements));
    const req = Object.assign({}, ...c.writes.map(w => w.result.items[0].requirements ?? {}));
    delete req.instructions;
    const bad = [];
    if (ROLE === 'measurement') {
      if (JSON.stringify(Object.entries(m).sort()) !== JSON.stringify(Object.entries(want.m).sort())) bad.push(`wrote ${JSON.stringify(m)}${c.outOfRange.length ? ' out of range ' + JSON.stringify(c.outOfRange) : ''}${c.relativeMissing.length ? ' missing ' + c.relativeMissing : ''}`);
      if (!!want.repeat !== c.repeatLast) bad.push(`repeat ${c.repeatLast}`);
    } else {
      if (JSON.stringify(Object.entries(req).sort()) !== JSON.stringify(Object.entries(want.r).sort())) bad.push(`wrote ${JSON.stringify(req)}`);
      if (want.latkan !== undefined && c.latkanCount !== want.latkan) bad.push(`latkan ${c.latkanCount}`);
      if (!!want.same !== c.sameDesign) bad.push(`same ${c.sameDesign}`);
    }
    const ok = !bad.length;
    r.ok += ok; if (held) r.held += ok;
    if (!ok) r.wrong.push(`${held ? '[held] ' : ''}${text} (${garment}) → ${bad.join('; ')} | want ${JSON.stringify(want.m ?? want.r)}${c.rejected.length ? ' | refused: ' + c.rejected.join('; ') : ''}`);
  }
}
const nHeld = CASES.filter(c => c[4]).length;
console.log(`\n${ROLE} eval`);
for (const [model, r] of Object.entries(results)) {
  r.ms.sort((a, b) => a - b);
  console.log(`\n${model}: ${r.ok}/${CASES.length} (${Math.round(100 * r.ok / CASES.length)}%) · held-out ${r.held}/${nHeld} · errors ${r.fails} · p50 ${r.ms[Math.floor(r.ms.length / 2)]} ms, p95 ${r.ms[Math.min(r.ms.length - 1, Math.floor(r.ms.length * 0.95))]} ms`);
  for (const w of r.wrong) console.log('   ✖ ' + w);
}
