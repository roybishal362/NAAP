// Spike: which provider/model/method combos give valid structured JSON, and how fast. Prints no secrets.
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { ChatOpenAI } from '@langchain/openai';
import { z } from 'zod';
const env = parseEnv(readFileSync(new URL('../../.env', import.meta.url), 'utf8'));
const GROQ = 'https://api.groq.com/openai/v1', GEM = 'https://generativelanguage.googleapis.com/v1beta/openai/';
const schema = z.object({
  agent_parts: z.array(z.object({ agent: z.enum(['customer','measurement','design','billing','book']), text: z.string() })),
  for_naap: z.boolean(),
});
const sys = 'You route one sentence spoken in an Indian tailoring shop. Split it into parts and give each part to one agent: customer (names, phone), measurement (body measurements with numbers), design (neck, sleeves, cut, lapel, cloth), billing (price, advance, dates), book (questions about past orders, dues). for_naap=false if the sentence is small talk not meant for the app. Reply in JSON.';
const sentence = 'aaj Meera ji ka blouse, armhole 16 aur sleeve round 11, front neck pan gola, 400 rupay';
async function run(label, key, base, model, method, kwargs) {
  const llm = new ChatOpenAI({ model, apiKey: key, configuration: { baseURL: base }, temperature: 0, maxRetries: 0, timeout: 8000, modelKwargs: kwargs });
  const t = Date.now();
  try {
    const out = await llm.withStructuredOutput(schema, { method, name: 'route' }).invoke([{ role: 'system', content: sys }, { role: 'user', content: sentence }]);
    console.log(label.padEnd(44), method.padEnd(16), String(Date.now() - t).padStart(5) + 'ms', 'OK', JSON.stringify(out).slice(0, 150));
  } catch (e) {
    console.log(label.padEnd(44), method.padEnd(16), String(Date.now() - t).padStart(5) + 'ms', 'FAIL', String(e.status || '') , String(e.message).replace(/gsk_\w+|AQ\.\S+/g, '<key>').slice(0, 160));
  }
}
const which = process.argv[2] || 'all';
if (which === 'all' || which === 'keys') for (const k of ['GROQ_API_KEY', 'GROQ_API_KEY_2', 'GROQ_API_KEY_3'])
  await run(k + ' qwen3.8-27b', env[k].trim(), GROQ, 'qwen/qwen3.8-27b', 'jsonMode', { reasoning_effort: 'none' });
if (which === 'all' || which === 'methods') for (const [m, kw] of [['qwen/qwen3.8-27b', { reasoning_effort: 'none' }], ['openai/gpt-oss-20b', { reasoning_effort: 'low' }], ['openai/gpt-oss-120b', { reasoning_effort: 'low' }]])
  for (const method of ['jsonSchema', 'functionCalling', 'jsonMode']) await run('acct1 ' + m, env.GROQ_API_KEY.trim(), GROQ, m, method, kw);
if (which === 'all' || which === 'gemini') {
  const r = await fetch(GEM + 'models', { headers: { Authorization: 'Bearer ' + env.GEMINI_API_KEY.trim() } });
  const body = await r.text();
  console.log('gemini models list:', r.status, r.ok ? JSON.parse(body).data.map(m => m.id).filter(id => /flash/.test(id)).slice(0, 12).join(', ') : body.replace(/AQ\.\S+/g, '<key>').slice(0, 200));
}
if (which === 'gem2') for (const m of ['gemini-3.1-flash-lite', 'gemini-flash-latest', 'gemini-2.5-flash-lite'])
  for (const method of ['jsonSchema', 'jsonMode']) await run('gemini ' + m, env.GEMINI_API_KEY.trim(), GEM, m, method, m.includes('2.5') ? {} : { reasoning_effort: 'none' });
