import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { ChatOpenAI } from '@langchain/openai';
import { z } from 'zod';
const env = parseEnv(readFileSync('E:/scaler/naap/.env', 'utf8'));
const Route = z.object({
  small_talk: z.boolean(),
  garment: z.string().nullable(),
  parts: z.array(z.object({ agent: z.enum(['customer','measurement','design','billing','book']), text: z.string() })),
});
const sys = 'Route one sentence from an Indian tailoring shop. Split into parts for agents customer (names), measurement (numbers for body parts), design, billing, book. small_talk=true only for chit-chat. Reply in JSON.';
const qs = ['front neck pan gola chahiye', 'mudda saadhe pandrah, baju gola gyarah, lambai chaudah', 'aaj mera ji ka blouse banana hai'];
for (const model of ['openai/gpt-oss-20b', 'openai/gpt-oss-120b']) for (const strict of [false, true]) for (const q of qs) {
  const llm = new ChatOpenAI({ model, apiKey: env.GROQ_API_KEY_2.trim(), configuration: { baseURL: 'https://api.groq.com/openai/v1' }, temperature: 0, maxRetries: 0, timeout: 8000, modelKwargs: { reasoning_effort: 'low' } });
  const t = Date.now();
  try {
    const out = await llm.withStructuredOutput(Route, { method: 'jsonSchema', name: 'route', strict }).invoke([{ role: 'system', content: sys }, { role: 'user', content: q }]);
    console.log('OK  ', model.slice(7), 'strict=' + strict, Date.now() - t, 'ms', JSON.stringify(out));
  } catch (e) { console.log('FAIL', model.slice(7), 'strict=' + strict, Date.now() - t, 'ms', e.status, String(e.message).replace(/gsk_\w+/g,'<key>').slice(0, 300)); }
}
