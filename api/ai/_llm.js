// The model pool behind Naap's agents. Capacity = up to 10 Groq accounts × 3 models. Each pair has its own free limit
// (Groq's rate-limits page and headers, checked 13 Dec 2026): 30 requests a minute, 1,000 a day (refilled
// continuously), 8,000 tokens a minute and 200,000 tokens a day. gpt-oss prompts are cached by Groq and cached tokens
// do not count, so an orchestrator call costs ~740 counted tokens (1,479 sent, 1,024 cached, 281 out); qwen has no
// cache, so its calls count in full. Then Gemini as the last cloud fallback. Every call walks the agent's preferred models; within a model the starting
// account rotates so load spreads evenly; a pair that answered 429 rests until its reset time; a bad key rests for
// 10 minutes. Built on LangChain (ChatOpenAI against the providers' OpenAI-compatible endpoints + withStructuredOutput).
// Output format per model, measured in eval/agents/dbg400.mjs: gpt-oss with tool calls sometimes calls a made-up tool
// named "json" (Groq 400), so gpt-oss uses strict JSON-schema decoding (constrained: always valid, 0.3–1.0 s); qwen
// fails JSON-schema mode, so it uses tool calls; Gemini uses JSON-schema.
import { ChatOpenAI } from '@langchain/openai';
import { GROQ_KEY_NAMES } from './_keys.js';
export { GROQ_KEY_NAMES };

const GROQ = 'https://api.groq.com/openai/v1';
const GEMINI = 'https://generativelanguage.googleapis.com/v1beta/openai/';
export const GEMINI_MODEL = 'gemini-3.1-flash-lite';
const resting = new Map(); // bucket → epoch ms when it may be used again
const models = new Map();  // bucket|timeout|schema → runnable
let turn = 0;

/** Keys from the environment (Vercel) or, locally, from whatever getter the dev server passes in. */
export function keysFrom(get = name => process.env[name]?.trim()) {
  return { groq: GROQ_KEY_NAMES.map(n => get(n)).filter(Boolean), gemini: get('GEMINI_API_KEY') || undefined };
}

const effort = name => name.startsWith('openai/gpt-oss') ? 'low' : 'none';
const method = (provider, name) => provider === 'gemini' || name.startsWith('openai/gpt-oss') ? 'jsonSchema' : 'functionCalling';

function runnable(provider, account, key, name, schema, schemaName, timeout, maxTokens) {
  const id = `${provider}:${account}:${name}|${timeout}|${schemaName}|${maxTokens}`;
  let r = models.get(id);
  if (!r) {
    const llm = new ChatOpenAI({
      model: name, apiKey: key, temperature: 0, maxRetries: 0, timeout, maxTokens,
      configuration: { baseURL: provider === 'groq' ? GROQ : GEMINI },
      modelKwargs: { reasoning_effort: effort(name) },
    });
    const m = method(provider, name);
    r = llm.withStructuredOutput(schema, { method: m, name: schemaName, ...(m === 'jsonSchema' && provider === 'groq' ? { strict: true } : {}) });
    models.set(id, r);
  }
  return r;
}

const statusOf = e => e?.status ?? e?.response?.status ?? e?.lc_error_code;
function rest(bucket, e) {
  const s = statusOf(e);
  const after = Number(e?.headers?.['retry-after'] ?? e?.response?.headers?.get?.('retry-after'));
  const ms = s === 429 ? (Number.isFinite(after) && after > 0 ? after * 1000 : 20000) : s === 401 || s === 403 ? 600000 : s >= 500 ? 5000 : 0;
  if (ms) resting.set(bucket, Date.now() + ms);
}
/** Mask long digit runs (phone numbers) before text goes to a provider that may keep it (Gemini free tier). */
export const maskDigits = text => String(text).replace(/(?:\d[\s-]?){6,}/g, '######');
const short = e => String(e?.message ?? e).replace(/gsk_\w+|AQ\.[\w-]+/g, '<key>').replace(/\s+/g, ' ').slice(0, 90);

/**
 * Run one agent call. `models` = Groq model names in preference order. `nameFree` allows Gemini (its free tier may
 * use data to improve Google products, so it never sees names, phone numbers or the book); `geminiUser` is the
 * smaller message it gets instead (only the routed words, never the whole sentence or the recent turns).
 * Returns { out, by, ms, tried } or throws (err.tried lists every bucket and why it failed).
 */
export async function callAgent({ keys, models: names, schema, schemaName, system, user, geminiUser, nameFree = false, timeout = 2500, deadline = Date.now() + 4000, maxTokens = 600 }) {
  const started = Date.now(), tried = [];
  const plan = [];
  const n = keys.groq.length;
  const start = n ? turn++ % n : 0;
  for (const name of names) for (let i = 0; i < n; i++) {
    const a = (start + i) % n;
    plan.push({ provider: 'groq', account: a + 1, key: keys.groq[a], name });
  }
  if (nameFree && keys.gemini) plan.push({ provider: 'gemini', account: 1, key: keys.gemini, name: GEMINI_MODEL });
  const badModel = new Set(); // a 400 / empty answer depends on the content, so another account of that model won't help
  let lastError;
  for (const p of plan) {
    const bucket = `${p.provider}:${p.account}:${p.name}`;
    if (badModel.has(p.name)) continue;
    if ((resting.get(bucket) ?? 0) > Date.now()) { tried.push(bucket + ' resting'); continue; }
    const left = deadline - Date.now();
    if (left < 350) { tried.push('deadline'); break; }
    const ms = Math.min(timeout, left);
    const u = p.provider === 'gemini' ? maskDigits(geminiUser ?? user) : user;
    try {
      const out = await runnable(p.provider, p.account, p.key, p.name, schema, schemaName, ms, maxTokens)
        .invoke([{ role: 'system', content: system }, { role: 'user', content: u }]);
      if (out == null || typeof out !== 'object') throw Object.assign(new Error('empty answer'), { status: 'empty' });
      return { out, by: { provider: p.provider, account: p.account, model: p.name }, ms: Date.now() - started, tried };
    } catch (e) {
      lastError = e;
      rest(bucket, e);
      const s = statusOf(e);
      if (s === 400 || s === 'empty' || s === 'OUTPUT_PARSING_FAILURE') badModel.add(p.name);
      tried.push(`${bucket} ${s ?? (/timed? ?out|abort/i.test(String(e?.message)) ? 'timeout' : 'error')}: ${short(e)}`);
    }
  }
  const err = new Error('all model buckets failed');
  err.tried = tried; err.cause = lastError;
  throw err;
}

/** For tests: forget resting buckets and cached clients. */
export function resetPool() { resting.clear(); models.clear(); turn = 0; }
export const poolState = () => Object.fromEntries([...resting].filter(([, t]) => t > Date.now()).map(([b, t]) => [b, Math.round((t - Date.now()) / 1000)]));
