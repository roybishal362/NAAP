// Ears bench: the same synthetic clips (Kokoro TTS of eval/corpus.json, plus shop noise from ears_noise.py) through
// each speech engine, scored by the app's own reader: a clip is right when every spoken measurement comes out exactly
// (and nothing extra is written). Never uses the private recordings in eval/real/.
// Usage: node eval/agents/ears.mts <dir> [<dir> ...]   env ENGINES=groq-v3,groq-turbo,sarvam,sarvam-codemix
// Groq accounts 1 and 2 only (account 3 is kept for the demo).
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { parse } from '../../src/lib/parse.ts';
import { TAILOR_KEYTERMS } from '../../api/voice/_sarvam.js';

const env = Object.fromEntries(readFileSync('.env', 'utf8').split(/\r?\n/).filter(l => /^\s*[A-Z0-9_]+\s*=/.test(l)).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')]; }));
const groqKeys = [env.GROQ_API_KEY, env.GROQ_API_KEY_2].filter(Boolean);
const corpus = JSON.parse(readFileSync('eval/corpus.json', 'utf8')) as { kind: string; text: string; truth: Record<string, number> }[];
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

let gi = 0;
async function groq(audio: Buffer, model: string) {
  const key = groqKeys[gi++ % groqKeys.length];
  const form = new FormData();
  form.set('file', new Blob([audio], { type: 'audio/wav' }), 'phrase.wav');
  form.set('model', model); form.set('language', 'hi'); form.set('temperature', '0'); form.set('response_format', 'json');
  let r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: 'Bearer ' + key }, body: form });
  for (let tries = 0; r.status === 429 && tries < 4; tries++) { // scored on hearing, not on rate limits
    await sleep(1000 * Math.min(20, Number(r.headers.get('retry-after')) || 5));
    r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: 'Bearer ' + groqKeys[gi++ % groqKeys.length] }, body: form });
  }
  if (!r.ok) throw new Error('groq ' + r.status + ' ' + (await r.text()).replace(/org_\w+/g, '<org>').slice(0, 120));
  return (await r.json()).text as string;
}
async function sarvam(audio: Buffer, mode: string, keyterms = true) {
  const form = new FormData();
  form.set('file', new Blob([audio], { type: 'audio/wav' }), 'phrase.wav');
  form.set('model', 'saaras:v4'); form.set('mode', mode); form.set('language_code', 'hi-IN');
  if (keyterms) form.set('keyterms', JSON.stringify(TAILOR_KEYTERMS));
  const r = await fetch('https://api.sarvam.ai/speech-to-text', { method: 'POST', headers: { 'api-subscription-key': env.SARVAM_API_KEY }, body: form });
  if (!r.ok) throw new Error('sarvam ' + r.status + ' ' + (await r.text()).slice(0, 160));
  return (await r.json()).transcript as string;
}
const ENGINES: Record<string, { run: (a: Buffer) => Promise<string>; gap: number }> = {
  'groq-v3': { run: a => groq(a, 'whisper-large-v3'), gap: 3200 },
  'groq-turbo': { run: a => groq(a, 'whisper-large-v3-turbo'), gap: 3200 },
  sarvam: { run: a => sarvam(a, 'transcribe'), gap: 400 },
  'sarvam-nokey': { run: a => sarvam(a, 'transcribe', false), gap: 400 },
  'sarvam-codemix': { run: a => sarvam(a, 'codemix'), gap: 400 },
};

function score(text: string, truth: Record<string, number>) {
  const got: Record<string, number> = {};
  for (const it of parse(text).items) Object.assign(got, it.measurements);
  const keys = Object.keys(truth);
  const fieldsRight = keys.filter(k => Math.abs((got[k] ?? -99) - truth[k]) < 0.01).length;
  const extra = Object.keys(got).filter(k => !(k in truth));
  return { ok: fieldsRight === keys.length && !extra.length, fieldsRight, fields: keys.length, got };
}

const engines = (process.env.ENGINES ?? 'groq-v3,groq-turbo,sarvam,sarvam-codemix').split(',');
const dirs = process.argv.slice(2);
const report: Record<string, unknown> = {};
for (const dir of dirs) {
  const files = readdirSync(dir).filter(f => f.endsWith('.wav')).sort();
  // The engines run side by side (each at its own pace); groq-v3 and groq-turbo share accounts 1 and 2.
  await Promise.all(engines.map(async (name, ei) => {
    await sleep(ei * 300);
    const rows: unknown[] = []; let ok = 0, fr = 0, fn = 0, errors = 0; const ms: number[] = [];
    // A "split" phrase is said in two halves (052.wav "छाती", 052b.wav "साढ़े बयालीस"): heard texts are joined, scored once.
    const heard = new Map<string, string>();
    for (const f of files) {
      const audio = readFileSync(`${dir}/${f}`);
      const t = Date.now();
      let text = '';
      try { text = await ENGINES[name].run(audio); } catch (e) { errors++; text = 'ERROR ' + String((e as Error).message); }
      ms.push(Date.now() - t);
      const k = f.replace(/b\.wav$/, '.wav');
      heard.set(k, heard.has(k) ? heard.get(k) + ' ' + text : text);
      await sleep(ENGINES[name].gap);
    }
    for (const [f, text] of heard) {
      const c = corpus[parseInt(f, 10)];
      const s = score(text, c.truth);
      if (s.ok) ok++; fr += s.fieldsRight; fn += s.fields;
      rows.push({ f, kind: c.kind, said: c.text, heard: text, ok: s.ok, truth: c.truth, got: s.got });
    }
    ms.sort((a, b) => a - b);
    const line = `${dir.split('/').pop()} ${name.padEnd(15)} phrases ${ok}/${heard.size} (${Math.round(100 * ok / heard.size)}%)  fields ${fr}/${fn}  errors ${errors}  p50 ${ms[Math.floor(ms.length / 2)]} ms`;
    console.log(line);
    report[`${dir}|${name}`] = { line, rows };
  }));
}
writeFileSync(process.env.OUT ?? 'eval/out/ears.json', JSON.stringify(report, null, 1));
