// Question agent eval: vague fitting sentences → one grounded question (or silence for people talking).
// Run: node eval/question_eval.mjs   (about one request per case, paced under the free per-minute limit)
import fs from 'node:fs';
import { writeQuestion } from '../api/ai/_question.js';
const env = fs.existsSync('.env') ? fs.readFileSync('.env', 'utf8') : '';
const key = process.env.GROQ_API_KEY || (env.match(/^GROQ_API_KEY=(.*)$/m) || [])[1]?.trim().replace(/^["']|["']$/g, '');
if (!key) { console.log('GROQ_API_KEY not set'); process.exit(0); }
const KURTI = { length: 'लंबाई', chest: 'छाती', waist: 'कमर', hip: 'हिप', shoulder: 'कंधा', sleeve_length: 'बाजू की लंबाई', sleeve_round: 'बाजू की गोलाई' };
const BLOUSE = { chest: 'छाती', waist: 'कमर', shoulder: 'कंधा', length: 'लंबाई', sleeve_length: 'बाजू की लंबाई', neck_front: 'आगे का गला', neck_back: 'पीछे का गला', armhole: 'मोहरी' };
// [heard, garment, fields, current, expect: 'ask' | 'silent', expected field or null]
const CASES = [
  ['neeche se thoda sa kam kar do', 'kurti', KURTI, { length: 40 }, 'ask', 'length'],
  ['thoda short chahiye', 'blouse', BLOUSE, { length: 15, sleeve_length: 8 }, 'ask', null],
  ['kamar thodi dheeli rakhna', 'kurti', KURTI, { waist: 31 }, 'ask', 'waist'],
  ['बाजू की लंबाई बढ़ा दो', 'kurti', KURTI, { sleeve_length: 16 }, 'ask', 'sleeve_length'],
  ['gale ki gehrai kam karo', 'blouse', BLOUSE, { neck_front: 7 }, 'ask', 'neck_front'],
  ['fitting thodi tight hai', 'blouse', BLOUSE, { chest: 34 }, 'ask', null],
  ['kandhe pe thoda loose', 'blouse', BLOUSE, { shoulder: 14 }, 'ask', 'shoulder'],
  ['aapko kaisa gala chahiye?', 'blouse', BLOUSE, {}, 'silent', null],
  ['chai thandi ho gayi', 'kurti', KURTI, {}, 'silent', null],
  ['arre beta, homework kiya?', 'blouse', BLOUSE, {}, 'silent', null],
  ['peeche se thoda lamba', 'kurti', KURTI, { length: 40 }, 'ask', 'length'],
  ['mohri thodi chaudi', 'blouse', BLOUSE, { armhole: 16 }, 'ask', 'armhole'],
];
let pass = 0; const times = [];
for (const [heard, garment, fields, current, expect, field] of CASES) {
  await new Promise(r => setTimeout(r, Number(process.env.PACE_MS ?? 4000)));
  const t = Date.now(); const r = await writeQuestion({ heard, garment, fields, current, lang: 'hi' }, key, { timeoutMs: 6000 }); const ms = Date.now() - t; times.push(ms);
  const problems = [];
  if (!r) problems.push('no answer');
  else {
    if (expect === 'ask' && !r.question) problems.push('stayed silent');
    if (expect === 'silent' && r.question) problems.push('asked when it should not');
    if (expect === 'ask' && field && r.field !== field) problems.push('field ' + r.field);
    const allowed = new Set([...(heard.match(/\d+/g) ?? []), ...Object.values(current).map(String)]);
    if ((r.question?.match(/\d+(?:\.\d+)?/g) ?? []).some(d => !allowed.has(d))) problems.push('invented number');
    if (/रहा हूँ|सकता हूँ|ता हूँ/u.test(r.question ?? '')) problems.push('male form');
  }
  if (!problems.length) pass++;
  console.log((problems.length ? 'FAIL ' : 'ok   ') + String(ms).padStart(5) + 'ms ' + heard.padEnd(30) + ' → ' + JSON.stringify(r && { q: r.question, f: r.field }) + (problems.length ? '  ✗ ' + problems.join(', ') : ''));
}
times.sort((a, b) => a - b);
console.log(`\n${pass}/${CASES.length} passed · median ${times[Math.floor(times.length / 2)]} ms`);
