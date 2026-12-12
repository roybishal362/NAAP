// Backup recognizer: Cloudflare Workers AI, Whisper large-v3-turbo. Used only when Groq is busy, failing or over budget.
// Free allowance is 10,000 neurons a day; at $0.000513 per audio minute (≈47 neurons) that is ≈214 minutes a day.
// We stop well before that (CF_DAILY_MINUTES, default 180), so the backup never bills. Best effort per function instance;
// the Cloudflare dashboard's own limit is the hard cap. Audio is sent in memory and not stored by Naap.
const MODEL = '@cf/openai/whisper-large-v3-turbo';
let day = '', seconds = 0;

export function cloudflareConfigured(env = process.env) {
  return Boolean(env.CF_ACCOUNT_ID?.trim() && env.CF_API_TOKEN?.trim());
}

/**
 * Seconds of audio in a PCM WAV, for the budget. The header's byte rate (offset 28) is untrusted, so it is capped at
 * 16 kHz mono 16-bit (32000 B/s, what the app sends): a forged 0 or huge rate can only over-count, never dodge the cap.
 */
export function wavSeconds(wav) {
  const declared = wav.length >= 44 ? wav.readUInt32LE(28) : 0;
  const byteRate = declared > 0 ? Math.min(declared, 32000) : 32000;
  return Math.max(0, wav.length - 44) / byteRate;
}

/** Reserves the clip's minutes in today's (UTC) budget; false when it would go over. */
export function reserveCloudflare(clipSeconds, env = process.env, now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  if (today !== day) { day = today; seconds = 0; }
  const raw = String(env.CF_DAILY_MINUTES ?? '').trim();
  const minutes = raw === '' ? 180 : Number(raw);
  const limit = (Number.isFinite(minutes) ? Math.max(0, minutes) : 180) * 60;   // a typo must not remove the cap
  if (seconds + clipSeconds > limit) return false;
  seconds += clipSeconds;
  return true;
}
export function resetCloudflareBudget() { day = ''; seconds = 0; }

/** Returns the transcript, or throws. The REST answer may be wrapped in { result } (Cloudflare's API envelope). */
export async function cloudflareWhisper(wav, lang, env = process.env) {
  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(env.CF_ACCOUNT_ID.trim())}/ai/run/${MODEL}`;
  const r = await fetch(url, {
    method: 'POST', signal: AbortSignal.timeout(20000),
    headers: { Authorization: 'Bearer ' + env.CF_API_TOKEN.trim(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ audio: wav.toString('base64'), language: lang === 'auto' ? undefined : lang, task: 'transcribe', vad_filter: true }),
  });
  if (!r.ok) throw Object.assign(new Error('cloudflare ' + r.status), { status: r.status });
  const data = await r.json();
  const text = data?.result?.text ?? data?.text;
  if (typeof text !== 'string') throw new Error('cloudflare: no text');
  return text;
}
