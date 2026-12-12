// The Ask fallback: only the question goes out, only an intent object comes back, and the usual guards apply.
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { whisperReading } from '../api/voice/transcribe.js';
import chat from '../api/ai/chat.js';
import { resetRateLimits } from '../api/voice/_guard.js';

process.env.VERCEL = '1';
function call(body, headers = {}, method = 'POST') {
  const buf = Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  const req = Object.assign(Readable.from([buf]), { method, headers: { host: 'naap.test', origin: 'https://naap.test', ...headers }, query: {} });
  return new Promise((resolve) => {
    const res = { code: 200, headers: {}, payload: undefined, setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
      status(c) { this.code = c; return this; }, json(p) { this.payload = p; resolve(this); }, end() { resolve(this); } };
    void chat(req, res);
  });
}

it('sends only the question, returns only the intent; refuses other sites, junk and missing keys', async () => {
  resetRateLimits();
  const realFetch = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (url, o) => { sent.push([String(url), JSON.parse(o.body)]); return Response.json({ choices: [{ message: { content: '{"intent":"pay","name":"Priya","amount":300}' } }], usage: { secret: 1 } }); };
  try {
    delete process.env.GROQ_API_KEY;
    assert.equal((await call({ q: 'priya ne 300 diye' })).code, 503);
    process.env.GROQ_API_KEY = 'fixture';
    assert.equal((await call({ q: 'x' }, { origin: 'https://evil.example' })).code, 403);
    assert.equal((await call({ q: 'x' }, {}, 'GET')).code, 405);
    assert.equal((await call({ q: '' })).code, 400);
    assert.equal((await call({ q: 'a'.repeat(301) })).code, 400);
    assert.equal((await call('not json')).code, 400);
    const ok = await call({ q: 'priya ne 300 diye', book: [{ name: 'should never be forwarded' }] });
    assert.equal(ok.code, 200);
    assert.deepEqual(ok.payload, { intent: { intent: 'pay', name: 'Priya', amount: 300 } });
    assert.equal(ok.headers['cache-control'], 'no-store');
    const [url, body] = sent.at(-1);
    assert.equal(url, 'https://api.groq.com/openai/v1/chat/completions');
    assert.equal(body.model, 'openai/gpt-oss-20b');
    assert.equal(body.messages.length, 2);
    assert.equal(body.messages[1].content, 'priya ne 300 diye', 'only the question text');
    assert.ok(!JSON.stringify(body).includes('should never be forwarded'));
    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: 'not json at all' } }] });
    assert.deepEqual((await call({ q: 'kuch bhi' })).payload, { intent: { intent: 'unknown' } });
    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '[1,2]' } }] });
    assert.deepEqual((await call({ q: 'kuch bhi' })).payload, { intent: { intent: 'unknown' } });
    globalThis.fetch = async () => new Response('', { status: 429 });
    assert.equal((await call({ q: 'kuch bhi' })).code, 429);
  } finally { globalThis.fetch = realFetch; delete process.env.GROQ_API_KEY; }
});

it('one address is limited to 12 questions a minute', async () => {
  resetRateLimits();
  process.env.GROQ_API_KEY = 'fixture';
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '{"intent":"brief"}' } }] });
  try {
    const codes = [];
    for (let i = 0; i < 13; i++) codes.push((await call({ q: 'aaj ka haal' }, { 'x-forwarded-for': '9.9.9.9' })).code);
    assert.deepEqual(codes.slice(0, 12), Array(12).fill(200));
    assert.equal(codes[12], 429);
  } finally { globalThis.fetch = realFetch; delete process.env.GROQ_API_KEY; resetRateLimits(); }
});

it('marks weak Whisper segments without changing a clean transcript', () => {
  const text = 'waist 30';
  assert.deepEqual(whisperReading({text,segments:[{avg_logprob:-0.25,no_speech_prob:0.02}]}), {text,engine:'groq'});
  assert.equal(whisperReading({text,segments:[{avg_logprob:-1.2}]}).uncertain,true);
  assert.equal(whisperReading({text,segments:[{no_speech_prob:0.8}]}).uncertain,true);
});

it('fitting verification passes only the utterance and allowed field keys, and returns only quoted evidence', async () => {
  resetRateLimits();
  const realFetch = globalThis.fetch, oldKey = process.env.GROQ_API_KEY;
  const request = {task:'verify-fitting',q:'arm hole 17',fields:['armhole'],book:[{customer:'private'}]};
  const candidate = {field:'armhole',fieldWords:'arm hole',valueWords:'17'};
  let result = {...candidate,value:99};
  try {
    process.env.GROQ_API_KEY = 'fixture';
    globalThis.fetch = async (_url,init) => {
      const {messages} = JSON.parse(init.body);
      assert.deepEqual(JSON.parse(messages[1].content), {transcript:request.q,fields:request.fields});
      return Response.json({choices:[{message:{content:JSON.stringify({candidate:result})}}]});
    };
    assert.deepEqual((await call(request)).payload,{candidate});
    result = {...result,field:'waist'};
    assert.deepEqual((await call(request)).payload,{candidate:null});
    assert.equal((await call({...request,fields:[]})).code,400);
  } finally {
    globalThis.fetch = realFetch;
    if (oldKey === undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY = oldKey;
    resetRateLimits();
  }
});

it('specialists see a single utterance and independently return exact evidence when another specialist fails', async () => {
  const {reviewWork} = await import('../api/ai/_workReview.js');
  resetRateLimits();
  const original=globalThis.fetch;
  const seen=[];
  try {
    const text='Keep the seam inside. Shipping 75.';
    globalThis.fetch=async (_url,init)=>{
      const {messages}=JSON.parse(init.body);
      seen.push(JSON.parse(messages[1].content));
      if (messages[0].content.includes('absolute body measurements')) return new Response('',{status:503});
      const design=messages[0].content.includes('garment construction');
      const rows=design?[{quote:'Keep the seam inside'},{quote:'made up'}]:[{field:'shipping',quote:'Shipping 75',valueWords:'75'}];
      return Response.json({choices:[{message:{content:JSON.stringify({rows})}}]});
    };
    const rows=await reviewWork(text,['chest'],'fixture');
    assert.equal(seen.length,3);
    assert.ok(seen.every(s=>s.transcript===text));
    assert.deepEqual(rows,[{role:'design',quote:'Keep the seam inside'},{role:'billing',quote:'Shipping 75',field:'shipping',valueWords:'75'}]);
  } finally {globalThis.fetch=original;resetRateLimits();}
});
