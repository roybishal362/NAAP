// Reply agent (L5) eval: realistic FACTS from the turn → the model's line → safeReply. Reports how often the model's
// own words survive the safety check (ack / question), why a part was replaced, latency, and prints every final line
// for a read-through. Groq accounts 1 and 2 only (account 3 is kept for the demo).
//   node eval/agents/reply.mts [rounds]
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { keysFrom } from '../../api/ai/_llm.js';
import { writeReply } from '../../api/ai/_agents.js';
import { safeReply, localAck } from '../../src/agents/pipeline.ts';
import type { Facts } from '../../src/agents/types.ts';

const env = parseEnv(readFileSync(new URL('../../.env', import.meta.url), 'utf8'));
const keys = keysFrom(n => n === 'GROQ_API_KEY_3' ? '' : env[n]?.trim());
type Case = { facts: Facts; lang: 'hi' | 'en'; last?: string };
const C = (facts: Facts, lang: 'hi' | 'en' = 'hi', last?: string): Case => ({ facts, lang, last });
const CASES: Case[] = [
  C({ done: ['{name}', 'नई ग्राहक', 'ब्लाउज़'], ask: '{name} जी का फ़ोन नंबर बताइए?' }),
  C({ done: ['फ़ोन नंबर'], ask: 'कपड़ा ग्राहक का अपना है या दुकान से?' }),
  C({ done: ['कपड़ा ग्राहक का (सिल्क)'], ask: 'नाप बताइए: लंबाई, छाती, कमर?' }),
  C({ done: ['लंबाई 14', 'छाती 36', 'कमर 32'], ask: 'आगे का गला कैसा रखना है?' }),
  C({ done: ['आगे गला पान', 'प्रिंसेस कट'], ask: 'कंधा और मुड्ढा कितना?' }),
  C({ done: ['कंधा 14½', 'मुड्ढा 16'], ask: 'बाजू की लंबाई और बाजू गोलाई?' }),
  C({ done: ['बाजू 10', 'बाजू गोलाई 11', 'आगे गला 7', 'पीछे गला 8'], ask: 'पीछे डोरी लगानी है?' }),
  C({ done: ['पीछे डोरी', 'बाजू कोहनी तक', 'कप नहीं'], ask: 'सिलाई ₹400 बनती है। एडवांस कितना मिला?' }),
  C({ done: ['एडवांस ₹200'], ask: 'डिलीवरी कब चाहिए?' }),
  C({ done: [], warn: 'शुक्रवार, 18 दिसंबर को पहले से 3 ऑर्डर हैं।', ask: 'शनिवार, 19 दिसंबर कर दूँ?' }),
  C({ done: ['डिलीवरी शुक्रवार, 18 दिसंबर'], ask: 'और कुछ बनवाना है?' }),
  C({ done: [], goodbye: true }),
  C({ done: ['कमर 34'], warn: 'पिछली बार कमर 30 थी, 4 इंच का फ़र्क है।', ask: 'कमर 34 ही लिखूँ?' }),
  C({ done: ['{name}', 'पुरानी ग्राहक'], ask: 'पिछली बार वाला ब्लाउज़ ही बनाना है या नया?' }),
  C({ done: [], steer: 'चाय की बात बाद में, पहले नाप पूरा कर लें।', ask: 'छाती कितनी है?' }),
  C({ done: ['कोट / ब्लेज़र', 'नॉच लैपल', 'दो बटन', 'साइड वेंट'], ask: 'कोट का कपड़ा कितना मीटर है?' }),
  C({ done: ['कपड़ा 3 मीटर'], ask: 'छाती, कमर और कंधा बताइए?' }),
  C({ done: ['पैंट', 'कमर 32', 'लंबाई 40'], ask: 'पैंट की मोहरी कितनी?' }),
  C({ done: ['{name}', 'new customer', 'blouse'], ask: "What is {name}'s phone number?" }, 'en'),
  C({ done: ['chest 36', 'waist 32', 'length 14'], ask: 'Which front neck does she want?' }, 'en'),
  C({ done: ['advance ₹500'], ask: 'When should it be delivered?' }, 'en'),
  C({ done: [], warn: 'Friday 18 December already has 3 orders.', ask: 'Shall I make it Saturday 19 December?' }, 'en'),
  C({ done: ['delivery Saturday 19 December'], ask: 'Anything else to make?' }, 'en'),
  C({ done: [], goodbye: true }, 'en'),
];
const rounds = Number(process.argv[2] ?? 1);
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
let n = 0, ownAck = 0, ackCases = 0, ownQ = 0, qCases = 0, fail = 0; const ms: number[] = []; const models: Record<string, number> = {};
const why: string[] = [];
for (let round = 0; round < rounds; round++) for (const c of CASES) {
  n++;
  const t0 = Date.now();
  const r = await writeReply(c.facts, c.lang, c.last, keys).catch(e => { fail++; return undefined; });
  ms.push(Date.now() - t0);
  if (r) models[r.trace.by.model] = (models[r.trace.by.model] ?? 0) + 1;
  const line = safeReply(r, c.facts, c.lang);
  const local = localAck(c.facts, c.lang);
  const hasAck = !!(c.facts.done.length || c.facts.warn || c.facts.steer || c.facts.goodbye);
  const norm = (t: string) => t.replace(/[\s।.!?,]+/gu, ' ').trim();
  if (hasAck) { ackCases++; const kept = !!r && !!r.ack && norm(line).startsWith(norm(r.ack)); if (kept) ownAck++; else if (r) why.push(`ACK replaced: "${r.ack}" (done: ${c.facts.done.join(', ')}${c.facts.warn ? ' | warn' : ''}${c.facts.steer ? ' | steer' : ''}) → "${local}"`); }
  if (c.facts.ask) { qCases++; const kept = !!r && !!r.question && norm(line).endsWith(norm(r.question)); if (kept) ownQ++; else if (r) why.push(`Q replaced: "${r.question}" (ask: ${c.facts.ask})`); }
  console.log(`${String(Date.now() - t0).padStart(5)} ms ${r ? r.trace.by.model + '/' + r.trace.by.account : 'FAILED'}\n   facts: ${JSON.stringify(c.facts)}\n   → ${line}`);
  await sleep(1500);
}
ms.sort((a, b) => a - b);
console.log('\n--- why parts were replaced ---\n' + why.join('\n'));
console.log(`\nreplies ${n}, failed ${fail}; own ack ${ownAck}/${ackCases}, own question ${ownQ}/${qCases}; p50 ${ms[Math.floor(ms.length / 2)]} ms, p95 ${ms[Math.floor(ms.length * 0.95)]} ms; models ${JSON.stringify(models)}`);
