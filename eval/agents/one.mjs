// Prints the raw agent outputs for one sentence (debugging aid). Local only; prints no secrets.
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { keysFrom } from '../../api/ai/_llm.js';
import { runAgents } from '../../api/ai/_agents.js';
const env = parseEnv(readFileSync(new URL('../../.env', import.meta.url), 'utf8'));
const [q, asked, garment] = process.argv.slice(2);
const r = await runAgents({ q, asked: asked || null, turns: [], garment: garment || null, garments: [], today: '2026-12-13', lang: 'hi' }, keysFrom(n => env[n]?.trim()));
console.log(JSON.stringify({ route: r.route, out: r.out, trace: r.trace.map(t => [t.agent, t.ms, t.by?.model, t.failed]) }, null, 1));
