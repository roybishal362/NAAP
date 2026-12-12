// Which model writes Naap's replies best? Same facts to each model; prints its two parts and what Naap would say
// after the phone's safety check (src/agents/pipeline.ts safeReply). Local only. Prints no secrets.
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { keysFrom } from '../../api/ai/_llm.js';
import { ROLE_MODELS, writeReply } from '../../api/ai/_agents.js';
import { safeReply } from '../../src/agents/pipeline.ts';
const env = parseEnv(readFileSync(new URL('../../.env', import.meta.url), 'utf8'));
const keys = keysFrom(n => env[n]?.trim());
const sets = [
  { done: ['{name}', 'ब्लाउज़', 'नई ग्राहक'], ask: '{name} का फ़ोन नंबर बता दीजिए?' },
  { done: ['मुड्ढा 15.5', 'बाजू गोलाई 11', 'लंबाई 14'], ask: 'छाती कितना?' },
  { done: ['पान गला'], steer: 'ठीक है, पहले नाप ले लेते हैं।', ask: 'लंबाई कितना?' },
  { done: [], ask: 'रेट कार्ड से ₹400 बनता है (डिज़ाइन वाला ब्लाउज़ ₹400)। यही लिख दूँ?' },
  { done: ['एडवांस ₹500'], warn: 'उस दिन पहले से 3 ऑर्डर हैं; शनिवार, 19 दिसंबर खाली है', ask: 'शुक्रवार, 18 दिसंबर पक्का कर दूँ?' },
  { done: ['नॉच लैपल', 'दो बटन', 'साइड वेंट'], ask: 'जेब कैसी? फ्लैप या जेटेड?' },
  { done: [], goodbye: true },
];
for (const model of (process.argv[2] ? process.argv[2].split(',') : ['qwen/qwen3.8-27b', 'openai/gpt-oss-120b', 'openai/gpt-oss-20b'])) {
  ROLE_MODELS.reply = [model];
  let ok = 0, ms = 0;
  console.log('\n=== ' + model);
  for (const f of sets) {
    try {
      const r = await writeReply(f, 'hi', null, keys);
      const line = safeReply(r, f, 'hi');
      const own = line === [r.ack, r.question].filter(Boolean).join(' ').replace(/([।.!?])\s*[।.]/gu, '$1');
      ok += own ? 1 : 0; ms += r.trace.ms;
      console.log(`${own ? 'OWN ' : 'SAFE'} ${String(r.trace.ms).padStart(5)}ms  ack="${r.ack}"  q="${r.question}"\n      → ${line}`);
    } catch (e) { console.log('FAIL', (e.tried ?? []).join(' | ').slice(0, 200)); }
  }
  console.log(`${model}: own words kept ${ok}/${sets.length}, avg ${Math.round(ms / sets.length)} ms`);
}
