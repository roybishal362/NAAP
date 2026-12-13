import { it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';

it('posts selected Groq requests as audio, exposes availability and forwards quota failures', async () => {
  const realFetch = globalThis.fetch;
  const originalKey = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = 'fixture-key';
  // The real .env must not leak in (its Sarvam key would send this test's fake audio to Sarvam).
  const originalEnvFile = process.env.NAAP_ENV_FILE;
  process.env.NAAP_ENV_FILE = 'no-such-env-file';
  const {voiceApi} = await import('./voice.mjs');
  const app=express();
  app.use('/api/voice',voiceApi);
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  const url='http://127.0.0.1:'+server.address().port+'/api/voice';
  const posted=[];
  globalThis.fetch=async (input,options)=>{
    if (String(input)!=='https://api.groq.com/openai/v1/audio/transcriptions') return realFetch(input,options);
    posted.push(options);
    return posted.length===1 ? Response.json({text:'कमर सत्ताईस'}) : new Response('',{status:429});
  };
  try {
    const info=await (await realFetch(url+'/providers')).json();
    assert.equal(info.groq,true);
    assert.ok(!JSON.stringify(info).includes('fixture-key'));
    const audio=Buffer.alloc(50);audio.write('RIFF');audio.write('WAVE',8);
    const request=(headers={Origin:new URL(url).origin})=>realFetch(url+'/transcribe?lang=hi&engine=groq',{method:'POST',headers:{'Content-Type':'audio/wav',...headers},body:audio});
    assert.equal((await request({})).status,403,'a script with no Origin cannot use the shop key');
    assert.deepEqual(await (await request()).json(),{text:'कमर सत्ताईस',engine:'groq'});
    assert.equal(posted[0].body.get('model'),'whisper-large-v3');
    assert.equal(posted[0].body.get('language'),'hi');
    assert.equal(posted[0].body.get('file').size,audio.length);
    assert.equal(posted[0].headers.Authorization,'Bearer fixture-key');
    assert.equal((await request()).status,429);
    // Self-hosted backup: Groq busy → Cloudflare Workers AI, with the account and token from the environment.
    process.env.CF_ACCOUNT_ID='acct-fixture'; process.env.CF_API_TOKEN='cf-fixture';
    const { resetCloudflareBudget } = await import('../api/voice/_cloudflare.js'); resetCloudflareBudget();
    const cf=[];
    globalThis.fetch=async (input,options)=>{
      if (String(input)==='https://api.groq.com/openai/v1/audio/transcriptions') return new Response('',{status:429,headers:{'retry-after':'7'}});
      if (String(input).startsWith('https://api.cloudflare.com/')) { cf.push([String(input),options]); return Response.json({result:{text:'कमर अट्ठाईस'}}); }
      return realFetch(input,options);
    };
    assert.deepEqual(await (await request()).json(),{text:'कमर अट्ठाईस',engine:'cloudflare'});
    assert.match(cf[0][0],/accounts\/acct-fixture\/ai\/run\/@cf\/openai\/whisper-large-v3-turbo$/);
    assert.equal(cf[0][1].headers.Authorization,'Bearer cf-fixture');
    assert.equal(JSON.parse(cf[0][1].body).audio,audio.toString('base64'));
    globalThis.fetch=async (input,options)=>String(input).startsWith('https://api.') ? new Response('',{status:500}) : realFetch(input,options);
    const both=await request();
    assert.equal(both.status,429,'both clouds down: the browser takes over');
    assert.ok(both.headers.get('retry-after'));
    delete process.env.CF_ACCOUNT_ID; delete process.env.CF_API_TOKEN;
  } finally {
    globalThis.fetch=realFetch;
    if (originalKey===undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY=originalKey;
    if (originalEnvFile===undefined) delete process.env.NAAP_ENV_FILE; else process.env.NAAP_ENV_FILE=originalEnvFile;
    await new Promise(resolve=>server.close(resolve));
  }
});

it('speaks with Sarvam, only caches fixed prompts, validates input and reports when the voice is missing', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const realFetch = globalThis.fetch;
  const originalKey = process.env.SARVAM_API_KEY;
  const cache = mkdtempSync(tmpdir() + '/naap-voice-');
  process.env.NAAP_VOICE_CACHE = cache;
  process.env.NAAP_ENV_FILE = cache + '/no.env';   // never read the developer's real keys in tests
  const { voiceApi } = await import('./voice.mjs?speak');
  const app = express();
  app.use('/api/voice', voiceApi);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port + '/api/voice/speak';
  const calls = [];
  globalThis.fetch = async (input, options) => {
    if (String(input) !== 'https://api.sarvam.ai/text-to-speech') return realFetch(input, options);
    calls.push(JSON.parse(options.body));
    return Response.json({ request_id: 'x', audios: [Buffer.from('ID3fake-mp3').toString('base64')] });
  };
  const say = (body) => realFetch(url, { method: 'POST', headers: { 'content-type': 'application/json', origin: new URL(url).origin }, body: JSON.stringify(body) });
  try {
    process.env.SARVAM_API_KEY = '';
    process.env.NAAP_FREE_VOICE = '0';
    assert.equal((await say({ text: 'नमस्ते', lang: 'hi' })).status, 501, 'no voice service: the app falls back to the browser');
    process.env.SARVAM_API_KEY = 'fixture-sarvam';
    assert.equal((await say({ text: 'नमस्ते', lang: 'hi' })).status, 501, 'the Sarvam key alone (for recognition) does not switch the voice');
    assert.equal(calls.length, 0);
    delete process.env.NAAP_FREE_VOICE;
    process.env.NAAP_SARVAM_VOICE = '1';
    assert.equal((await say({ text: '', lang: 'hi' })).status, 400);
    assert.equal((await say({ text: 'x'.repeat(401), lang: 'hi' })).status, 400);
    const first = await say({ text: 'छाती 34। लिख दूँ?', lang: 'hi' });
    assert.equal(first.status, 200);
    assert.equal(first.headers.get('content-type'), 'audio/mpeg');
    assert.equal(Buffer.from(await first.arrayBuffer()).toString(), 'ID3fake-mp3');
    assert.equal(calls[0].model, 'bulbul:v4-flash');
    assert.equal(calls[0].language_code, 'hi-IN');
    assert.equal(calls[0].output_audio_codec, 'mp3');
    const again = await say({ text: 'छाती 34। लिख दूँ?', lang: 'hi' });
    assert.equal(again.status, 200);
    assert.equal(calls.length, 2, 'fitting-specific words are synthesized without disk caching');
    await say({text:'लिख दूँ?',lang:'hi'});
    await say({text:'लिख दूँ?',lang:'hi'});
    assert.equal(calls.length,3,'fixed prompts may be reused');
  } finally {
    globalThis.fetch = realFetch;
    if (originalKey === undefined) delete process.env.SARVAM_API_KEY; else process.env.SARVAM_API_KEY = originalKey;
    delete process.env.NAAP_VOICE_CACHE;
    delete process.env.NAAP_ENV_FILE;
    delete process.env.NAAP_SARVAM_VOICE;
    await new Promise(resolve => server.close(resolve));
    rmSync(cache, { recursive: true, force: true });
  }
});

it('refuses a page that reached this computer under another name (DNS rebinding)', async () => {
  const { voiceApi } = await import('./voice.mjs');
  const http = await import('node:http');
  const app = express(); app.use('/api/voice', voiceApi);
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  const port = server.address().port;
  const get = (host) => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: '/api/voice/providers', headers: { Host: host } }, r => { r.resume(); resolve(r.statusCode); }).on('error', reject);
  });
  try {
    assert.equal(await get('evil.example:' + port), 403);
    assert.equal(await get('localhost:' + port), 200);
    assert.equal(await get('127.0.0.1:' + port), 200);
  } finally { await new Promise(resolve => server.close(resolve)); }
});

it('uses one speaker for Hindi and English, so Naap sounds like the same person in both', async () => {
  const { voiceFor } = await import('./voice.mjs');
  const saved = process.env.NAAP_VOICE; delete process.env.NAAP_VOICE;
  try { assert.equal(voiceFor('hi'), voiceFor('en')); } finally { if (saved !== undefined) process.env.NAAP_VOICE = saved; }
});
