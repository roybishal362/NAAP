// Vercel functions (api/) behave like the self-hosted server: same answers, same limits, no real network.
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import providers from '../api/voice/providers.js';
import status from '../api/voice/status.js';
import transcribe from '../api/voice/transcribe.js';

function call(handler, { method = 'GET', body = Buffer.alloc(0), headers = {}, query = {} } = {}) {
  const req = Object.assign(Readable.from(body.length ? [body] : []), { method, headers: { host: 'naap.test', ...headers }, query });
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
    const ok = await call(transcribe, { method: 'POST', body: wav(), headers: { origin: 'https://naap.test' }, query: { lang: 'hi', engine: 'groq' } });
    assert.equal(ok.code, 200);
    assert.deepEqual(ok.payload, { text: 'कमर अट्ठाईस' });
    assert.equal(sent.length, 1);
    assert.equal(sent[0][0], 'https://api.groq.com/openai/v1/audio/transcriptions');
    assert.equal(sent[0][1].body.get('model'), 'whisper-large-v3');
    assert.equal(sent[0][1].body.get('prompt'), null, 'no prompt: it leaks into noisy transcripts');
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.GROQ_API_KEY;
  }
});
