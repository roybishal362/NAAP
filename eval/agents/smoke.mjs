// Smoke run of the agent graph on the known repro sentences: prints the route, each specialist's output, which
// model answered and how long it took. Local only (eval/ never deploys). Prints no secrets.
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { keysFrom, poolState } from '../../api/ai/_llm.js';
import { ROLE_MODELS, runAgents, writeReply } from '../../api/ai/_agents.js';
import { resolveWhen } from '../../src/agents/when.js';
if (process.env.ORCH) ROLE_MODELS.orchestrator = process.env.ORCH.split(',');

const env = parseEnv(readFileSync(new URL('../../.env', import.meta.url), 'utf8'));
const keys = keysFrom(n => env[n]?.trim());
const today = '2026-12-13';
const cases = [
  { q: 'aaj mera ji ka blouse banana hai' },
  { q: 'unke liye blouse banana hai' },
  { q: 'front neck pan gola chahiye', garment: 'blouse' },
  { q: 'armhole 16 aur sleeve round 11', garment: 'blouse' },
  { q: 'aap baithiye, chai lenge?' },
  { q: 'blazer banana hai, chest 40, notch lapel, do button, side vent' },
  { q: 'solah', asked: 'मुड्ढा कितना है?', garment: 'blouse' },
  { q: 'Friday tak de dena, 500 advance diya hai', garment: 'blouse' },
  { q: 'Meera ji ka kitna baaki hai' },
  { q: 'mudda saadhe pandrah, baju gola gyarah, lambai chaudah', garment: 'blouse' },
];
const only = process.argv[2] ? Number(process.argv[2]) : null;
for (const [i, c] of cases.entries()) {
  if (only !== null && i !== only) continue;
  const ctx = { q: c.q, asked: c.asked, garment: c.garment, turns: [], today, lang: 'hi' };
  const t = Date.now();
  const r = await runAgents(ctx, keys);
  const ms = Date.now() - t;
  console.log(`\n#${i} "${c.q}"  → ${ms} ms`);
  console.log('  route:', JSON.stringify(r.route));
  for (const [k, v] of Object.entries(r.out)) console.log(`  ${k}:`, JSON.stringify(v));
  for (const d of r.out.billing?.dates ?? []) console.log('  date:', d.words, '→', resolveWhen(today, d));
  for (const s of r.trace) console.log(`  · ${s.agent.padEnd(12)} ${String(s.ms).padStart(5)} ms ${s.failed ? 'FAILED' : s.by.model + ' acct' + s.by.account} ${s.tried?.length ? 'tried=' + s.tried.join(' | ') : ''}`);
}
if (process.argv[3] === 'reply') {
  const t = Date.now();
  const r = await writeReply({ done: ['मुड्ढा 16', 'बाजू गोलाई 11'], ask: 'आगे का गला कितना गहरा?', warn: null, steer: null, goodbye: false }, 'hi', [], keys);
  console.log('\nreply:', r.say, `(${Date.now() - t} ms, ${r.trace.by.model})`);
}
console.log('\nresting buckets:', JSON.stringify(poolState()));
