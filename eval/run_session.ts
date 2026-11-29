/**
 * End-to-end session test: WAV → 40 ms frames → Utterances (the app's segmenter) → server/transcribe.py
 * (the app's recognizer worker) → Conversation (the app's phrase logic) → final slip, compared with truth.
 * Usage: node eval/run_session.ts eval/sessions/blouse-noisy.wav eval/sessions/blouse.json [--verbose]
 */
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { Utterances, wave } from '../src/lib/utterances.ts';
import { Conversation } from '../src/lib/conversation.ts';
import { emptyDraft } from '../src/lib/draft.ts';

const [wavPath, truthPath] = process.argv.slice(2);
const verbose = process.argv.includes('--verbose');
const { truth, lines } = JSON.parse(readFileSync(truthPath, 'utf8'));

function readWav(path: string) {
  const b = readFileSync(path);
  let p = 12, data = 0, len = 0;
  while (p < b.length) { const id = b.toString('ascii', p, p + 4), size = b.readUInt32LE(p + 4); if (id === 'data') { data = p + 8; len = size; break; } p += 8 + size; }
  const out = new Float32Array(len / 2);
  for (let i = 0; i < out.length; i++) out[i] = b.readInt16LE(data + 2 * i) / 32768;
  return out;
}

const worker = spawn(process.env.NAAP_PYTHON || 'python', ['-u', 'server/transcribe.py'], { stdio: ['pipe', 'pipe', 'inherit'] });
const rl = createInterface({ input: worker.stdout });
const waiting: ((s: string) => void)[] = [];
rl.on('line', l => { const msg = JSON.parse(l); if (msg.ready) return; waiting.shift()?.(msg.text ?? ''); });
const local = (wav: ArrayBuffer) => new Promise<string>(res => { waiting.push(res); worker.stdin.write(JSON.stringify({ audio: Buffer.from(wav).toString('base64'), lang: 'hi' }) + '\n'); });

const groqKey = process.argv.includes('--groq') ? (process.env.GROQ_API_KEY || (readFileSync('.env', 'utf8').match(/^GROQ_API_KEY=(.+)$/m)?.[1] ?? '').trim()) : '';
if (process.argv.includes('--groq') && !groqKey) { console.error('No GROQ_API_KEY in .env'); process.exit(1); }
async function groq(wav: ArrayBuffer) {
  const form = new FormData();
  form.set('file', new Blob([wav], { type: 'audio/wav' }), 'phrase.wav');
  form.set('model', 'whisper-large-v3'); form.set('language', 'hi'); form.set('temperature', '0'); form.set('response_format', 'json');
  if (process.env.GROQ_PROMPT) form.set('prompt', 'दर्ज़ी नाप ले रही है। लंबाई, सीट, छाती, कमर, कंधा, बाहें, मुड्ढा, मोहरी, बटम, गला।');
  const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: 'Bearer ' + groqKey }, body: form });
  if (!r.ok) return '[groq ' + r.status + ']';
  return ((await r.json()).text ?? '').trim();
}
let lastCall = 0;
const transcribe = async (wav: ArrayBuffer) => { if (!groqKey) return local(wav); const wait = lastCall + 3100 - Date.now(); if (wait > 0) await new Promise(r => setTimeout(r, wait)); lastCall = Date.now(); return groq(wav); };
const audio = readWav(wavPath);
const segments: { at: number; frames: Float32Array[] }[] = [];
let frameNo = 0;
const seg = new Utterances(frames => segments.push({ at: (frameNo - frames.length) * 0.04, frames }));
for (let i = 0; i + 640 <= audio.length; i += 640, frameNo++) seg.push(audio.slice(i, i + 640));
seg.flush();

const conv = new Conversation('hi');
let draft = emptyDraft();
const spoken: string[] = [];
const t0 = Date.now();
for (const s of segments) {
  const text = await transcribe(wave(s.frames, 16000));
  const step = conv.hear(text, draft, 'listening');
  draft = step.draft;
  // The app asks only at a pause; the simulator treats the gap before the next segment as that pause.
  const next = segments[segments.indexOf(s) + 1];
  const gap = next ? next.at - (s.at + s.frames.length * 0.04) : 9;
  const ask = gap >= 1.6 ? conv.prompt(draft) : null;
  if (ask) spoken.push(ask);
  if (verbose) console.log(`${s.at.toFixed(1).padStart(5)}s ${(s.frames.length * .04).toFixed(1)}s  "${text}"  ${JSON.stringify(draft.items[0].measurements)}${ask ? '  → Naap: ' + ask : ''}`);
}
worker.stdin.end();
const got = draft.items[0].measurements as Record<string, number>;
const keys = new Set([...Object.keys(truth), ...Object.keys(got)]);
const wrong = [...keys].filter(k => got[k] !== truth[k]);
console.log(`${wavPath.split(/[\\/]/).pop()}: ${keys.size - wrong.length}/${keys.size} fields exact, ${segments.length} segments for ${lines.length} spoken lines, ${spoken.length} check-backs, ${((Date.now() - t0) / 1000).toFixed(1)}s`);
for (const k of wrong) console.log(`  ✗ ${k}: got ${got[k]} want ${truth[k]}`);
