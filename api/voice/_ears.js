// Naap's ears in the cloud, shared by the Vercel function (api/voice/transcribe.js) and the local server
import { GROQ_KEY_NAMES } from '../ai/_keys.js';
// (server/voice.mjs) so both hear the same way.
// Order, chosen by eval/agents/ears.mts on 13 Dec 2026 (synthetic tailoring phrases in shop noise at 10 dB, scored by
// the app's own reader): Sarvam Saaras v4 95% of phrases right on voices never used for tuning (99/104), Groq Whisper
// large-v3 46% (48/104). So: Sarvam first; Groq Whisper, rotating every Groq account, when Sarvam is missing or fails;
// Cloudflare Whisper within its daily budget; then 429, and the phone falls back to the browser's own recognition.
import { sarvamTranscribe } from './_sarvam.js';
import { whisperReading } from './_whisper.js';
import { cloudflareConfigured, cloudflareWhisper, reserveCloudflare, wavSeconds } from './_cloudflare.js';

const resting = new Map(); // engine/account → epoch ms it may be used again
let turn = 0;
/** Tests: forget rests (as if every retry-after had passed). */
export function resetEars() { resting.clear(); turn = 0; }
const rests = (id) => (resting.get(id) ?? 0) > Date.now();
const rest = (id, seconds) => resting.set(id, Date.now() + 1000 * Math.min(120, Math.max(5, Number(seconds) || 20)));

const SARVAM_KEY_NAMES = ['SARVAM_API_KEY', 'SARVAM_API_KEY_2', 'SARVAM_API_KEY_3', 'SARVAM_API_KEY_4'];
export function earsConfigured(get) {
  return Boolean(SARVAM_KEY_NAMES.some(n => get(n)) || GROQ_KEY_NAMES.some(n => get(n)));
}

/** One WAV phrase → { status, body, retryAfter? }. `get(name)` reads a key; `cf` is the Cloudflare env (or undefined). */
export async function cloudTranscribe(audio, lang, get, cf) {
  let wait, skipped; // why Sarvam was not used (a status code only), returned with the text so a fallback is visible
  // Up to four Sarvam accounts: one with no credits left (402) or at its limit (429) moves on to the next, then to Whisper.
  const sarvamKeys = SARVAM_KEY_NAMES.map(n => get(n));
  let anySarvam = false;
  for (let k = 0; k < sarvamKeys.length; k++) {
    const key = sarvamKeys[k], id = k ? 'sarvam' + k : 'sarvam';
    if (!key) continue;
    anySarvam = true;
    if (rests(id)) { skipped = 'resting'; continue; }
    try { return { status: 200, body: await sarvamTranscribe(audio, { key, lang }) }; }
    catch (e) {
      skipped = String(e.status ?? (/timeout|abort/i.test(String(e?.name) + e?.message) ? 'timeout' : 'error'));
      // 402 = credits used up, 401/403 = bad key: rest longer so every phrase is not slowed by a failing call.
      if (e.status === 429) { wait = e.retryAfter; rest(id, e.retryAfter); }
      else if (e.status === 402 || e.status === 401 || e.status === 403) rest(id, 120);
    }
  }
  void anySarvam;
  const keys = GROQ_KEY_NAMES.map(n => get(n)).filter(Boolean);
  const start = keys.length ? turn++ % keys.length : 0;
  for (let i = 0; i < keys.length; i++) {
    const a = (start + i) % keys.length, id = 'groq' + a;
    if (rests(id)) { wait ??= String(Math.ceil((resting.get(id) - Date.now()) / 1000)); continue; } // tell the phone the real wait
    try {
      const form = new FormData();
      form.set('file', new Blob([audio], { type: 'audio/wav' }), 'phrase.wav');
      form.set('model', 'whisper-large-v3');
      if (lang !== 'auto') form.set('language', lang);
      form.set('temperature', '0');
      form.set('response_format', 'verbose_json');
      // No prompt: on noisy audio Whisper recites prompt text as if it were heard (tested on a real fitting).
      const remote = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST', headers: { Authorization: 'Bearer ' + keys[a] }, body: form, signal: AbortSignal.timeout(15000),
      });
      if (remote.ok) {
        const result = await remote.json();
        if (typeof result.text === 'string') return { status: 200, body: { ...whisperReading(result), ...(skipped && { sarvam: skipped }) } };
      } else if (remote.status === 429) { wait = remote.headers.get('retry-after'); rest(id, wait); }
      else if (remote.status === 401 || remote.status === 403) rest(id, 120);
    } catch { /* timeout or network: try the next account */ }
  }
  // `cf` undefined = process.env (Vercel); the local server passes its own .env reader.
  if (cloudflareConfigured(cf) && reserveCloudflare(wavSeconds(audio), cf)) {
    try { return { status: 200, body: { text: await cloudflareWhisper(audio, lang, cf), engine: 'cloudflare', ...(skipped && { sarvam: skipped }) } }; } catch { /* fall through */ }
  }
  return { status: 429, body: { error: 'busy' }, retryAfter: wait || '5' };
}
