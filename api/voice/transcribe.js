import { recognitionLanguage } from './_languages.js';
// Vercel: forwards one short WAV phrase to Groq Whisper large-v3. Mirrors server/voice.mjs.
// Audio is processed in memory and never stored. Without GROQ_API_KEY this answers 503 and the app uses the browser.
import { allowedOrigin, overBudget, rateLimited } from './_guard.js';
import { cloudflareConfigured, cloudflareWhisper, reserveCloudflare, wavSeconds } from './_cloudflare.js';

// These segment-level signals flag uncertain audio for a spoken check. They are not a word accuracy score.
export function whisperReading(result) {
  const uncertain = Array.isArray(result.segments) && result.segments.some(s =>
    Number.isFinite(s.avg_logprob) && s.avg_logprob < -1 || Number.isFinite(s.no_speech_prob) && s.no_speech_prob >= 0.65);
  return { text: result.text, engine: 'groq', ...(uncertain && { uncertain: true }) };
}

const LIMIT = 1024 * 1024;
// One tailor sends a phrase every 4–6 s (about 12 a minute); 30 leaves room for quick corrections.
const PER_MINUTE = 20;
// Groq allows 20 Whisper requests a minute for the whole account; keep a reserve.
const GLOBAL_PER_MINUTE = 15;

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > LIMIT) throw Object.assign(new Error('too large'), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!allowedOrigin(req)) return res.status(403).end();
  if (rateLimited(req, PER_MINUTE)) { res.setHeader('Retry-After', '5'); return res.status(429).json({ error: 'Too many requests' }); }
  const key = process.env.GROQ_API_KEY?.trim();
  const backup = cloudflareConfigured();
  if (!key && !backup) return res.status(503).json({ error: 'Cloud recognition is not configured' });
  let audio;
  try { audio = await readBody(req); } catch (e) { return res.status(e.status ?? 400).end(); }
  if (audio.length < 44 || audio.toString('ascii', 0, 4) !== 'RIFF' || audio.toString('ascii', 8, 12) !== 'WAVE') return res.status(400).end();
  const lang = recognitionLanguage(req.query?.lang);
  // Groq first; Cloudflare when Groq is missing, over our per-minute budget, rate-limited or failing.
  let groqBusy = !key || overBudget('whisper', GLOBAL_PER_MINUTE);
  let wait;
  if (!groqBusy) {
    const form = new FormData();
    form.set('file', new Blob([audio], { type: 'audio/wav' }), 'phrase.wav');
    form.set('model', 'whisper-large-v3');
    if (lang !== 'auto') form.set('language', lang);
    form.set('temperature', '0');
    form.set('response_format', 'verbose_json');
    // No prompt: on noisy audio Whisper recites prompt text as if it were heard (tested on a real fitting).
    try {
      const remote = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST', headers: { Authorization: 'Bearer ' + key }, body: form, signal: AbortSignal.timeout(20000),
      });
      if (remote.ok) {
        const result = await remote.json();
        if (typeof result.text === 'string') return res.status(200).json(whisperReading(result));
      } else if (remote.status === 429) wait = remote.headers.get('retry-after');
      groqBusy = true;
    } catch { groqBusy = true; }
  }
  if (backup && reserveCloudflare(wavSeconds(audio))) {
    try { return res.status(200).json({ text: await cloudflareWhisper(audio, lang), engine: 'cloudflare' }); } catch { /* fall through */ }
  }
  // Both unavailable: the app falls back to the browser's own recognition.
  res.setHeader('Retry-After', wait || '5');
  return res.status(429).json({ error: 'busy' });
}
