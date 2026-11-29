// Vercel: forwards one short WAV phrase to Groq Whisper large-v3. Mirrors server/voice.mjs.
// Audio is processed in memory and never stored. Without GROQ_API_KEY this answers 503 and the app uses the browser.
const LIMIT = 1024 * 1024;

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
  const origin = req.headers.origin;
  if (origin && (!URL.canParse(origin) || new URL(origin).host !== req.headers.host)) return res.status(403).end();
  const key = process.env.GROQ_API_KEY?.trim();
  if (!key) return res.status(503).json({ error: 'Groq is not configured' });
  let audio;
  try { audio = await readBody(req); } catch (e) { return res.status(e.status ?? 400).end(); }
  if (audio.length < 44 || audio.toString('ascii', 0, 4) !== 'RIFF' || audio.toString('ascii', 8, 12) !== 'WAVE') return res.status(400).end();
  const lang = req.query?.lang === 'en' ? 'en' : 'hi';
  const form = new FormData();
  form.set('file', new Blob([audio], { type: 'audio/wav' }), 'phrase.wav');
  form.set('model', 'whisper-large-v3');
  form.set('language', lang);
  form.set('temperature', '0');
  // No prompt: on noisy audio Whisper recites prompt text as if it were heard (tested on a real fitting).
  try {
    const remote = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST', headers: { Authorization: 'Bearer ' + key }, body: form, signal: AbortSignal.timeout(20000),
    });
    if (!remote.ok) return res.status(remote.status === 429 ? 429 : 502).json({ error: 'Cloud recognition unavailable' });
    const result = await remote.json();
    if (typeof result.text !== 'string') return res.status(502).end();
    return res.status(200).json({ text: result.text });
  } catch {
    return res.status(503).json({ error: 'Recognition unavailable' });
  }
}
