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

it('one address is limited to 24 agent calls a minute', async () => {
  resetRateLimits();
  process.env.GROQ_API_KEY = 'fixture';
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '{"intent":"brief"}' } }] });
  try {
    const codes = [];
    for (let i = 0; i < 25; i++) codes.push((await call({ q: 'aaj ka haal' }, { 'x-forwarded-for': '9.9.9.9' })).code);
    assert.deepEqual(codes.slice(0, 24), Array(24).fill(200));
    assert.equal(codes[24], 429);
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
    const models=[];
    globalThis.fetch=async (_url,init)=>{
      const {messages,model}=JSON.parse(init.body);
      seen.push(JSON.parse(messages[1].content));
      models.push((messages[0].content.includes('absolute body measurements')?'m:':messages[0].content.includes('garment construction')?'d:':'b:')+model);
      if (messages[0].content.includes('absolute body measurements')) return new Response('',{status:400});
      const design=messages[0].content.includes('garment construction');
      const rows=design?[{quote:'Keep the seam inside'},{quote:'made up'}]:[{field:'shipping',quote:'Shipping 75',valueWords:'75'}];
      return Response.json({choices:[{message:{content:JSON.stringify({rows})}}]});
    };
    const rows=await reviewWork(text,['chest'],'fixture');
    assert.equal(seen.length,3);
    assert.deepEqual(models.sort(),['b:openai/gpt-oss-120b','d:openai/gpt-oss-120b','m:openai/gpt-oss-20b'],'design and billing off the 20b bucket; a 400 is not retried');
    assert.ok(seen.every(s=>s.transcript===text));
    assert.deepEqual(rows,[{role:'design',quote:'Keep the seam inside'},{role:'billing',quote:'Shipping 75',field:'shipping',valueWords:'75'}]);
  } finally {globalThis.fetch=original;resetRateLimits();}
});

it('front desk: sends only the sentence to Qwen first, falls back to gpt-oss-20b, and cleans the answer', async () => {
  resetRateLimits();
  const realFetch = globalThis.fetch, oldKey = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = 'fixture';
  const sent = [];
  try {
    globalThis.fetch = async (url, o) => { const b = JSON.parse(o.body); sent.push(b);
      return Response.json({ choices: [{ message: { content: JSON.stringify({ intent: 'fitting', name: 'Meera', garments: ['blouse', 'spaceship'], say: 'ठीक है, मीरा जी का नाप शुरू करती हूँ।' }) } }] }); };
    const ok = await call({ task: 'desk', q: 'aaj Meera ji ka blouse ka naap lena hai', lang: 'hi', book: [{ name: 'never sent' }] });
    assert.equal(ok.code, 200);
    assert.deepEqual(ok.payload.desk, { intent: 'fitting', name: 'Meera', garments: ['blouse'], say: 'ठीक है, मीरा जी का नाप शुरू करती हूँ।', model: 'qwen/qwen3.8-27b' });
    assert.equal(sent[0].model, 'qwen/qwen3.8-27b');
    assert.equal(sent[0].reasoning_effort, 'none');
    assert.equal(sent[0].messages[1].content, 'aaj Meera ji ka blouse ka naap lena hai', 'only the sentence');
    assert.ok(!JSON.stringify(sent).includes('never sent'));
    // Qwen busy: the backup model (its own rate limit) answers.
    sent.length = 0;
    globalThis.fetch = async (url, o) => { const b = JSON.parse(o.body); sent.push(b.model);
      if (b.model.startsWith('qwen/')) return new Response('', { status: 429 });
      return Response.json({ choices: [{ message: { content: '{"intent":"billing","name":"Suresh","garments":[],"say":"Opening Suresh ji\'s bill."}' } }] }); };
    const backup = await call({ task: 'desk', q: 'Suresh ji ki billing dikhao', lang: 'en' });
    assert.deepEqual(sent, ['qwen/qwen3.8-27b', 'openai/gpt-oss-120b']);
    assert.equal(backup.payload.desk.intent, 'billing');
    assert.equal(backup.payload.desk.model, 'openai/gpt-oss-120b');
    // Malformed answers become "unclear" with nothing to apply; bad names never pass.
    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '{"intent":"delete_everything","name":"Meera123 <script>","garments":"blouse","say":"' + 'x'.repeat(300) + '"}' } }] });
    const junk = await call({ task: 'desk', q: 'kuch bhi', lang: 'hi' });
    assert.equal(junk.payload.desk.intent, 'unclear');
    assert.equal(junk.payload.desk.name, null);
    assert.deepEqual(junk.payload.desk.garments, []);
    assert.equal(junk.payload.desk.say.length, 160);
    // Every model down: a quick 503, and the app falls back to its own rules.
    globalThis.fetch = async () => new Response('', { status: 500 });
    assert.equal((await call({ task: 'desk', q: 'Meera ji ka naap', lang: 'hi' })).code, 503);
  } finally { globalThis.fetch = realFetch; if (oldKey === undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY = oldKey; resetRateLimits(); }
});

it('question agent: sends the sentence, garment, field names and slip numbers only; validates what comes back', async () => {
  resetRateLimits();
  const realFetch = globalThis.fetch, oldKey = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = 'fixture';
  const sent = [];
  try {
    globalThis.fetch = async (url, o) => { const b = JSON.parse(o.body); sent.push(b);
      return Response.json({ choices: [{ message: { content: JSON.stringify({ question: 'लंबाई अभी 40 इंच है, कितनी रखनी है?', field: 'length' }) } }] }); };
    const body = { task: 'question', q: 'neeche se thoda sa kam kar do', lang: 'hi', garment: 'kurti', fields: { length: 'लंबाई', chest: 'छाती' }, current: { length: 40, secret: 5, chest: 'x' }, customerName: 'never sent' };
    const ok = await call(body);
    assert.equal(ok.code, 200);
    assert.deepEqual(ok.payload.question, { question: 'लंबाई अभी 40 इंच है, कितनी रखनी है?', field: 'length', model: 'qwen/qwen3.8-27b' });
    const user = JSON.parse(sent[0].messages[1].content);
    assert.deepEqual(user, { heard: 'neeche se thoda sa kam kar do', garment: 'kurti', fields: { length: 'लंबाई', chest: 'छाती' }, current: { length: 40 } });
    assert.ok(!JSON.stringify(sent).includes('never sent'));
    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '{"question":null,"field":"hacked"}' } }] });
    assert.deepEqual((await call(body)).payload.question, { question: null, field: null, model: 'qwen/qwen3.8-27b' });
    assert.equal((await call({ ...body, fields: 'nope' })).code, 400);
  } finally { globalThis.fetch = realFetch; if (oldKey === undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY = oldKey; resetRateLimits(); }
});

it('a specialist whose model is rate limited gets the other model within its deadline', async () => {
  const {reviewWork} = await import('../api/ai/_workReview.js');
  resetRateLimits();
  const original=globalThis.fetch;
  const models=[];
  try {
    globalThis.fetch=async (_url,init)=>{
      const {model}=JSON.parse(init.body);
      models.push(model);
      if (model==='openai/gpt-oss-120b') return new Response('',{status:429});
      return Response.json({choices:[{message:{content:JSON.stringify({rows:[{quote:'Keep the seam inside'}]})}}]});
    };
    const rows=await reviewWork('Keep the seam inside.',['chest'],'fixture',['design']);
    assert.deepEqual(models,['openai/gpt-oss-120b','openai/gpt-oss-20b']);
    assert.deepEqual(rows,[{role:'design',quote:'Keep the seam inside'}]);
  } finally {globalThis.fetch=original;resetRateLimits();}
});
