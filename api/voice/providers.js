// Vercel: which voice features this deployment offers. Local Whisper and live captions need the Docker/desktop server.
export default function handler(_req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ groq: Boolean(process.env.GROQ_API_KEY?.trim()), voice: true, captions: { hi: false, en: false } });
}
