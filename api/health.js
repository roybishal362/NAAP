import { GROQ_KEY_NAMES } from './ai/_keys.js';
// Health, plus which keys this deployment can see (true/false and counts only, never a value): so a missing key on
// Vercel is found in one request, not by guessing on stage.
const has = name => Boolean(process.env[name]?.trim());
export default function handler(_req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    ok: true, service: 'naap', host: 'vercel', time: new Date().toISOString(),
    keys: { sarvam: has('SARVAM_API_KEY'), groq: GROQ_KEY_NAMES.filter(has).length, gemini: has('GEMINI_API_KEY') },
  });
}
