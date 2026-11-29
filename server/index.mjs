// Naap server: serves the built app and a tiny API. Starts with NO keys; optional keys only add features.
import express from 'express';
import { voiceApi } from './voice.mjs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(__dirname, '..', 'dist');
const PORT = Number(process.env.PORT || 3000);
const app = express();

app.disable('x-powered-by');
app.use('/api/voice', voiceApi);
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'naap', time: new Date().toISOString() }));

// What the app can use right now. Browser speech works without any key.
app.get('/api/config', (_req, res) => res.json({
  speech: 'local-or-browser',
  providers: '/api/voice/providers',
}));

app.use(express.static(dist, { maxAge: '1h', index: false }));
app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));

app.listen(PORT, '0.0.0.0', () => console.log(`Naap running on http://localhost:${PORT}`));
