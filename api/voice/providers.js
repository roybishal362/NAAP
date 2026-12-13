// Vercel: which voice features this deployment offers. Local Whisper and live captions need the Docker/desktop server.
// `groq` means "cloud recognition is available" (Sarvam, Groq, or the Cloudflare Whisper backup); the name is kept for older pages.
import { cloudflareConfigured } from './_cloudflare.js';
import { earsConfigured } from './_ears.js';

export default function handler(_req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ groq: earsConfigured(n => process.env[n]?.trim() || '') || cloudflareConfigured(), voice: true, captions: { hi: false, en: false } });
}
