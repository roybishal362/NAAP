// Vercel has no local recognizer; the app then uses Groq (if configured) or the browser's own speech service.
export default function handler(_req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ local: false });
}
