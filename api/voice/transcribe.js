import { recognitionLanguage } from './_languages.js';
// Vercel: one short WAV phrase → text. Sarvam Saaras v4 first, Groq Whisper (every account) next, Cloudflare Whisper
// last (see _ears.js for the measured reason). Mirrors server/voice.mjs. Audio is processed in memory, never stored.
// Without any key this answers 503 and the app uses the browser's own recognition.
import { allowedOrigin, rateLimited } from './_guard.js';
import { cloudflareConfigured } from './_cloudflare.js';
import { cloudTranscribe, earsConfigured } from './_ears.js';
export { whisperReading } from './_whisper.js';

const LIMIT = 1024 * 1024;
// One tailor sends a phrase every 4–6 s (about 12 a minute); 20 leaves room for quick corrections.
const PER_MINUTE = 20;
const get = name => process.env[name]?.trim() || '';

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
  if (!earsConfigured(get) && !cloudflareConfigured()) return res.status(503).json({ error: 'Cloud recognition is not configured' });
  let audio;
  try { audio = await readBody(req); } catch (e) { return res.status(e.status ?? 400).end(); }
  if (audio.length < 44 || audio.toString('ascii', 0, 4) !== 'RIFF' || audio.toString('ascii', 8, 12) !== 'WAVE') return res.status(400).end();
  const r = await cloudTranscribe(audio, recognitionLanguage(req.query?.lang), get);
  if (r.retryAfter) res.setHeader('Retry-After', r.retryAfter);
  return res.status(r.status).json(r.body);
}
