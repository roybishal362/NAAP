// Naap's agent pipeline endpoint (Vercel function; the local server mounts the same code in server/voice.mjs).
//   task 'run'     one heard sentence → orchestrator + routed specialists (LangGraph) → proposals + trace
//   task 'reply'   the phone's checked facts → Naap's next spoken line
//   task 'summary' the saved conversation → its important points (the order's record)
// It never receives the shop's book: only the sentence, Naap's last question, the last few turns and garment keys.
// Everything it returns is a PROPOSAL: the phone validates every value again (src/agents/checker.ts).
import { allowedOrigin, overBudget, rateLimited } from '../voice/_guard.js';
import { keysFrom } from './_llm.js';
import { runAgents, writeReply, writeSummary, writeExplain } from './_agents.js';
import { GARMENT_KEYS } from '../../src/agents/spec.js';

const PER_MINUTE = 90;          // one sentence = 'run' + 'reply'; a fast tailor says ~15 sentences a minute
const GLOBAL_PER_MINUTE = 150;  // per instance; the pool behind it rests any bucket Groq refuses
// oxlint-disable-next-line no-control-regex -- strips control characters on purpose
const clean = (v, max) => typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max) : '';

async function readJson(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  let raw = '';
  for await (const chunk of req) { raw += chunk; if (raw.length > 24000) throw Object.assign(new Error('too large'), { status: 413 }); }
  return JSON.parse(raw || '{}');
}

/** The validated context for one sentence, or null. */
export function runInput(body) {
  const q = clean(body?.q, 400);
  if (!q) return null;
  const today = /^\d{4}-\d{2}-\d{2}$/.test(body.today ?? '') ? body.today : new Date().toISOString().slice(0, 10);
  const turns = Array.isArray(body.turns) ? body.turns.slice(-6).map(t => ({ who: t?.who === 'naap' ? 'naap' : 'shop', text: clean(t?.text, 300) })).filter(t => t.text) : [];
  const garment = GARMENT_KEYS.includes(body.garment) ? body.garment : null;
  const garments = Array.isArray(body.garments) ? body.garments.filter(g => GARMENT_KEYS.includes(g)).slice(0, 8) : [];
  return { q, asked: clean(body.asked, 200) || null, turns, garment, garments, today, lang: body.lang === 'en' ? 'en' : 'hi', stage: clean(body.stage, 24) || null };
}

/** Facts for the reply: plain JSON of short strings / numbers / booleans only. */
export function factsInput(f) {
  if (!f || typeof f !== 'object' || Array.isArray(f)) return null;
  const json = JSON.stringify(f);
  if (json.length > 3000) return null;
  const ok = v => v == null || ['string', 'number', 'boolean'].includes(typeof v) && String(v).length <= 300 ||
    Array.isArray(v) && v.length <= 12 && v.every(ok) || typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length <= 12 && Object.values(v).every(ok);
  return ok(f) ? f : null;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!allowedOrigin(req)) return res.status(403).end();
  if (rateLimited(req, PER_MINUTE, Date.now(), 'agents:')) { res.setHeader('Retry-After', '5'); return res.status(429).json({ error: 'Too many requests' }); }
  return answerAgents(req, res);
}

/** Shared by Vercel and the self-hosted server (which passes keys read from .env). */
export async function answerAgents(req, res, keys = keysFrom()) {
  res.setHeader('Cache-Control', 'no-store');
  if (!keys.groq.length) return res.status(503).json({ error: 'Not configured' });
  let body;
  try { body = await readJson(req); } catch (e) { return res.status(e.status ?? 400).end(); }
  if (overBudget('agents', GLOBAL_PER_MINUTE)) { res.setHeader('Retry-After', '5'); return res.status(429).json({ error: 'busy' }); }
  try {
    if (body?.task === 'run') {
      const ctx = runInput(body);
      if (!ctx) return res.status(400).json({ error: 'Bad request' });
      const r = await runAgents(ctx, keys);
      if (!r.route) return res.status(503).json({ error: 'busy', trace: r.trace });
      return res.status(200).json(r);
    }
    if (body?.task === 'reply') {
      const facts = factsInput(body.facts);
      if (!facts) return res.status(400).json({ error: 'Bad request' });
      const r = await writeReply(facts, body.lang === 'en' ? 'en' : 'hi', clean(body.lastSaid, 300) || null, keys);
      return res.status(200).json(r);
    }
    if (body?.task === 'explain') {
      const q = clean(body.q, 120);
      if (!q) return res.status(400).json({ error: 'Bad request' });
      return res.status(200).json(await writeExplain(q, body.lang === 'en' ? 'en' : 'hi', keys));
    }
    if (body?.task === 'summary') {
      const lines = Array.isArray(body.lines) ? body.lines.slice(-200).map(l => ({ t: clean(l?.t, 8), who: l?.who === 'naap' ? 'naap' : 'shop', text: clean(l?.text, 300) })).filter(l => l.text) : [];
      if (!lines.length) return res.status(400).json({ error: 'Bad request' });
      return res.status(200).json(await writeSummary(lines, body.lang === 'en' ? 'en' : 'hi', keys));
    }
    return res.status(400).json({ error: 'Unknown task' });
  } catch (e) {
    res.setHeader('Retry-After', '5');
    return res.status(503).json({ error: 'busy', tried: e?.tried ?? [] });
  }
}
