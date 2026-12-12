// Prints Groq's rate-limit headers per account × model (one 1-token request each). No secrets printed.
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
const env = parseEnv(readFileSync(new URL('../../.env', import.meta.url), 'utf8'));
const accounts = ['GROQ_API_KEY', 'GROQ_API_KEY_2', 'GROQ_API_KEY_3'].filter(n => env[n]?.trim());
const models = process.argv.slice(2).length ? process.argv.slice(2) : ['openai/gpt-oss-20b', 'openai/gpt-oss-120b', 'qwen/qwen3.8-27b'];
for (const [i, n] of accounts.entries()) for (const model of models) {
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST', headers: { Authorization: 'Bearer ' + env[n].trim(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages: [{ role: 'user', content: 'hi' }], max_completion_tokens: 1 }),
  });
  const h = k => r.headers.get(k);
  console.log(`acct${i + 1} ${model.padEnd(22)} ${r.status}  RPD ${h('x-ratelimit-remaining-requests')}/${h('x-ratelimit-limit-requests')}  TPM ${h('x-ratelimit-remaining-tokens')}/${h('x-ratelimit-limit-tokens')}  reset req ${h('x-ratelimit-reset-requests')} tok ${h('x-ratelimit-reset-tokens')}`);
  if (!r.ok) console.log('   ', (await r.text()).slice(0, 200));
}
