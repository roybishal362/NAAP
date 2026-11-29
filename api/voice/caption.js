// Live captions run only on the self-hosted server (Vosk). Final transcripts are unaffected.
export default function handler(_req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(422).json({ error: 'Live captions are not available on this deployment' });
}
