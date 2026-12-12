// Debug: the billing agent on "20 tarikh tak chahiye" with call B's real recent turns. Local only; prints no secrets.
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { keysFrom } from '../../api/ai/_llm.js';
import { runAgents } from '../../api/ai/_agents.js';
const env = parseEnv(readFileSync(new URL('../../.env', import.meta.url), 'utf8'));
const keys = keysFrom(n => env[n]?.trim());
const turns = [
  { t: '10:01', who: 'shop', text: 'dono ka milake 3100 rupay' },
  { t: '10:01', who: 'naap', text: 'सिलाई ₹3,100 लिख लिया। पैंट: मोहरी मोड़नी है?' },
  { t: '10:01', who: 'shop', text: '1000 advance mila' },
  { t: '10:01', who: 'naap', text: 'एडवांस ₹1,000 लिख लिया। कब तक चाहिए?' },
];
for (let i = 0; i < Number(process.argv[2] ?? 4); i++) {
  const r = await runAgents({ q: '20 tarikh tak chahiye', asked: 'एडवांस ₹1,000 लिख लिया। कब तक चाहिए?', turns, garment: 'pant', garments: ['coat', 'pant'], today: '2026-12-13', lang: 'hi' }, keys);
  console.log(JSON.stringify({ parts: r.route?.parts, billing: r.out.billing, by: r.trace.map(t => [t.agent, t.by?.model, t.failed]) }));
}
