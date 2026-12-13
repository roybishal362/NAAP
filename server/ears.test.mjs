import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cloudTranscribe, earsConfigured } from '../api/voice/_ears.js';

const wav = Buffer.concat([Buffer.from('RIFF0000WAVE'), Buffer.alloc(64)]);
const env = o => n => o[n] ?? '';

test('ears: Sarvam first; Groq Whisper on the next account when Sarvam fails; a refusing account rests', async () => {
  const real = globalThis.fetch, calls = [];
  try {
    let sarvamUp = true;
    globalThis.fetch = async (url, opt) => {
      const u = String(url);
      calls.push(u.includes('sarvam') ? 'sarvam' : 'groq:' + opt.headers.Authorization.slice(-1));
      if (u.includes('sarvam')) return sarvamUp ? new Response(JSON.stringify({ transcript: 'कमर 34', language_code: 'hi-IN' })) : new Response('{}', { status: 500 });
      if (opt.headers.Authorization.endsWith('1')) return new Response('{}', { status: 429, headers: { 'retry-after': '30' } });
      return new Response(JSON.stringify({ text: 'कमर 34', segments: [] }));
    };
    const keys = env({ SARVAM_API_KEY: 's', GROQ_API_KEY: 'k1', GROQ_API_KEY_2: 'k2' });
    assert.ok(earsConfigured(keys));
    const a = await cloudTranscribe(wav, 'hi', keys);
    assert.deepEqual([a.status, a.body.engine, a.body.text], [200, 'sarvam', 'कमर 34']);
    sarvamUp = false; calls.length = 0;
    const b = await cloudTranscribe(wav, 'hi', keys);
    assert.deepEqual([b.status, b.body.engine], [200, 'groq']);
    assert.ok(calls.includes('groq:2'));
    calls.length = 0;
    await cloudTranscribe(wav, 'hi', keys); await cloudTranscribe(wav, 'hi', keys);
    assert.ok(!calls.includes('groq:1'), 'the account that answered 429 rests');
    globalThis.fetch = async () => new Response('{}', { status: 429, headers: { 'retry-after': '7' } });
    const none = await cloudTranscribe(wav, 'hi', env({ GROQ_API_KEY_3: 'k3' }));
    assert.equal(none.status, 429);
    assert.ok(!earsConfigured(env({})));
  } finally { globalThis.fetch = real; }
});
