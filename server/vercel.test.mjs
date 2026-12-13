// Vercel functions (api/) behave like the self-hosted server: same answers, same limits, no real network.
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import providers from '../api/voice/providers.js';
import status from '../api/voice/status.js';
import transcribe from '../api/voice/transcribe.js';
import { allowedOrigin, overBudget, rateLimited, resetRateLimits } from '../api/voice/_guard.js';

// These tests stand in for Vercel, where the platform routes by Host.
process.env.VERCEL = '1';

function call(handler, { method = 'GET', body = Buffer.alloc(0), headers = {}, query = {} } = {}) {
  const req = Object.assign(Readable.from(body.length ? [body] : []), { method, headers: { host: 'naap.test', origin: 'https://naap.test', ...headers }, query });
  return new Promise((resolve) => {
    const res = { code: 200, headers: {}, payload: undefined,
      setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
      status(c) { this.code = c; return this; },
      json(p) { this.payload = p; resolve(this); },
      end() { resolve(this); } };
    void handler(req, res);
  });
}
const wav = () => { const b = Buffer.alloc(64); b.write('RIFF'); b.write('WAVE', 8); return b; };

it('reports what a Vercel deployment can do', async () => {
  delete process.env.GROQ_API_KEY;
  assert.deepEqual((await call(providers)).payload, { groq: false, voice: true, captions: { hi: false, en: false } });
  process.env.GROQ_API_KEY = 'fixture';
  assert.equal((await call(providers)).payload.groq, true);
  assert.deepEqual((await call(status)).payload, { local: false });
  delete process.env.GROQ_API_KEY;
});

it('forwards a phrase to Groq, and refuses bad input, other sites and missing keys', async () => {
  const realFetch = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (url, options) => { sent.push([String(url), options]); return Response.json({ text: 'कमर अट्ठाईस' }); };
  try {
    assert.equal((await call(transcribe, { method: 'POST', body: wav() })).code, 503, 'no key');
    process.env.GROQ_API_KEY = 'fixture';
    assert.equal((await call(transcribe)).code, 405);
    assert.equal((await call(transcribe, { method: 'POST', body: Buffer.from('not audio, not audio, not audio, not audio, not audio') })).code, 400);
    assert.equal((await call(transcribe, { method: 'POST', body: Buffer.alloc(1024 * 1024 + 10) })).code, 413);
    assert.equal((await call(transcribe, { method: 'POST', body: wav(), headers: { origin: 'https://evil.example' } })).code, 403);
    assert.equal((await call(transcribe, { method: 'POST', body: wav(), headers: { origin: undefined } })).code, 403, 'no Origin: a script, not the app');
    const ok = await call(transcribe, { method: 'POST', body: wav(), headers: { origin: 'https://naap.test' }, query: { lang: 'hi', engine: 'groq' } });
    assert.equal(ok.code, 200);
    assert.deepEqual(ok.payload, { text: 'कमर अट्ठाईस', engine: 'groq' });
    assert.equal(sent.length, 1);
    assert.equal(sent[0][0], 'https://api.groq.com/openai/v1/audio/transcriptions');
    assert.equal(sent[0][1].body.get('model'), 'whisper-large-v3');
    assert.equal(sent[0][1].body.get('prompt'), null, 'no prompt: it leaks into noisy transcripts');
    assert.equal(sent[0][1].body.get('language'),'hi');
    await call(transcribe,{method:'POST',body:wav(),query:{lang:'auto'}});
    assert.equal(sent.at(-1)[1].body.has('language'),false,'a bilingual fitting lets Whisper identify each turn');
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.GROQ_API_KEY;
  }
});

it('limits each address, so one caller cannot use up the shared recognition quota', async () => {
  resetRateLimits();
  const req = { headers: { 'x-forwarded-for': '203.0.113.7, 10.0.0.1' } };
  const t = 1_000_000;
  for (let i = 0; i < 30; i++) assert.equal(rateLimited(req, 30, t + i), false);
  assert.equal(rateLimited(req, 30, t + 31), true, 'the 31st request in a minute is refused');
  assert.equal(rateLimited({ headers: { 'x-forwarded-for': '198.51.100.2' } }, 30, t + 32), false, 'other addresses are unaffected');
  assert.equal(rateLimited(req, 30, t + 61_000 + 31), false, 'a minute later the address is allowed again');
  process.env.NAAP_ALLOWED_ORIGINS = 'https://naap-stage.example';
  const { allowedOrigin } = await import('../api/voice/_guard.js');
  assert.equal(allowedOrigin({ headers: { host: 'naap.test', origin: 'https://naap-stage.example' } }), true);
  assert.equal(allowedOrigin({ headers: { host: 'naap.test', origin: 'https://evil.example' } }), false);
  delete process.env.NAAP_ALLOWED_ORIGINS;
  resetRateLimits();
});

it('off Vercel, a matching Host is not enough (DNS rebinding); only the fixed list counts', () => {
  delete process.env.VERCEL;
  assert.equal(allowedOrigin({ headers: { host: 'evil.example:3000', origin: 'http://evil.example:3000' } }), false);
  process.env.NAAP_PUBLIC_ORIGIN = 'https://naap-eight.vercel.app';
  assert.equal(allowedOrigin({ headers: { host: 'x', origin: 'https://naap-eight.vercel.app' } }), true);
  delete process.env.NAAP_PUBLIC_ORIGIN;
  process.env.VERCEL = '1';
  assert.equal(allowedOrigin({ headers: { host: 'naap.test', origin: 'https://naap.test' } }), true);
});

it('the global budget answers busy before the whole Groq account is used up', () => {
  resetRateLimits();
  const t = 5_000_000;
  for (let i = 0; i < 15; i++) assert.equal(overBudget('whisper', 15, t + i), false);
  assert.equal(overBudget('whisper', 15, t + 20), true, 'the 16th phrase in a minute, from anyone, is told to wait');
  assert.equal(overBudget('whisper', 15, t + 61_000), false);
  resetRateLimits();
});

it('when Groq is busy, Cloudflare Whisper takes the phrase, within a daily budget; both down means the browser', async () => {
  const { resetCloudflareBudget, wavSeconds } = await import('../api/voice/_cloudflare.js');
  const { resetEars } = await import('../api/voice/_ears.js');
  resetRateLimits(); resetCloudflareBudget(); resetEars();
  const realFetch = globalThis.fetch;
  const sent = [];
  // 2 s of 16 kHz mono 16-bit audio: byte rate 32,000.
  const clip = () => { const b = Buffer.alloc(44 + 64000); b.write('RIFF'); b.write('WAVE', 8); b.writeUInt32LE(32000, 28); return b; };
  assert.equal(wavSeconds(clip()), 2);
  let groq = 429;
  globalThis.fetch = async (url, o) => { sent.push(String(url));
    if (String(url).includes('groq')) return groq === 200 ? Response.json({ text: 'ग्रोक' }) : new Response('', { status: groq, headers: { 'retry-after': '7' } });
    const body = JSON.parse(o.body); assert.equal(typeof body.audio, 'string'); assert.equal(body.language, 'hi');
    assert.match(o.headers.Authorization, /^Bearer cf-fixture$/);
    return Response.json({ result: { text: 'कमर अट्ठाईस' }, success: true }); };
  Object.assign(process.env, { GROQ_API_KEY: 'fixture', CF_ACCOUNT_ID: 'acct', CF_API_TOKEN: 'cf-fixture', CF_DAILY_MINUTES: '0.05' }); // 3 s a day
  try {
    const r = await call(transcribe, { method: 'POST', body: clip(), query: { lang: 'hi' } });
    assert.deepEqual(r.payload, { text: 'कमर अट्ठाईस', engine: 'cloudflare' });
    assert.ok(sent[0].includes('groq') && sent[1] === 'https://api.cloudflare.com/client/v4/accounts/acct/ai/run/@cf/openai/whisper-large-v3-turbo');
    const over = await call(transcribe, { method: 'POST', body: clip(), query: { lang: 'hi' } });
    assert.equal(over.code, 429, 'the 3-second daily budget is used up: the browser takes over');
    assert.equal(over.headers['retry-after'], '7');
    groq = 200; resetEars(); // Groq's retry-after (7 s) has passed
    assert.deepEqual((await call(transcribe, { method: 'POST', body: clip() })).payload, { text: 'ग्रोक', engine: 'groq' }, 'Groq back: Groq first again');
    delete process.env.GROQ_API_KEY; resetCloudflareBudget(); sent.length = 0;
    assert.equal((await call(transcribe, { method: 'POST', body: clip() })).payload.engine, 'cloudflare', 'Cloudflare alone works too');
    assert.ok(!sent.some((u) => u.includes('groq')));
  } finally {
    globalThis.fetch = realFetch;
    for (const k of ['GROQ_API_KEY', 'CF_ACCOUNT_ID', 'CF_API_TOKEN', 'CF_DAILY_MINUTES']) delete process.env[k];
    resetRateLimits(); resetCloudflareBudget();
  }
});

it('Cloudflare budget cannot be dodged by a forged WAV header or a typo in CF_DAILY_MINUTES', async () => {
  const { resetCloudflareBudget, reserveCloudflare, wavSeconds } = await import('../api/voice/_cloudflare.js');
  const wav = (rate, bytes = 32000) => { const b = Buffer.alloc(44 + bytes); b.write('RIFF'); b.write('WAVE', 8); b.writeUInt32LE(rate, 28); return b; };
  assert.equal(wavSeconds(wav(32000)), 1);
  assert.equal(wavSeconds(wav(0)), 1, 'a zero byte rate counts as 16 kHz, not as free');
  assert.equal(wavSeconds(wav(4_000_000_000)), 1, 'a huge byte rate is capped');
  assert.equal(wavSeconds(wav(8000)), 4, 'a slower real rate is counted as declared');
  const day = new Date('2026-12-13T05:00:00Z');
  for (const [value, minutes] of [['abc', 180], ['', 180], [undefined, 180], ['1', 1], ['0', 0]]) {
    resetCloudflareBudget();
    const env = { CF_DAILY_MINUTES: value };
    assert.equal(reserveCloudflare(minutes * 60, env, day), true, `${value}: up to the cap`);
    assert.equal(reserveCloudflare(1, env, day), false, `${value}: nothing past the cap`);
  }
  resetCloudflareBudget();
});
