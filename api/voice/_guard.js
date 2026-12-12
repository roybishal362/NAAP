// Shared request checks for the Vercel voice functions (files starting with "_" are not routes).
//
// 1. Only Naap's own pages may call the paid/free cloud voice. Browsers always send an Origin header on
//    a POST, so a POST without one comes from a script, not from the app.
//    Extra origins (for example a separate stage deployment) can be listed in NAAP_ALLOWED_ORIGINS,
//    comma-separated: https://naap-stage.vercel.app
// 2. A per-address rate limit, so one caller cannot use up the shared recognition quota.
//    It is best effort (memory of one function instance); a Vercel Firewall rule is the stronger layer.

// An Origin check stops other websites from using a visitor's browser as a free proxy (CSRF). It does NOT stop
// scripts, which can send any Origin; the per-address limit, the global budget and the Vercel firewall rule do that.
export function allowedOrigin(req) {
  const origin = req.headers.origin;
  if (!origin || !URL.canParse(origin)) return false;
  const host = new URL(origin).host;
  const listed = [process.env.NAAP_PUBLIC_ORIGIN, ...(process.env.NAAP_ALLOWED_ORIGINS ?? '').split(',')]
    .map(s => s?.trim()).filter(Boolean);
  if (listed.some(o => URL.canParse(o) && new URL(o).host === host)) return true;
  // Vercel routes by Host, so a page on this very deployment (production or a preview URL) may call it.
  // Off Vercel (self-hosting) Host can be forged by DNS rebinding, so only the fixed list counts there.
  return Boolean(process.env.VERCEL) && host === req.headers.host;
}

const hits = new Map();
export function clientAddress(req) {
  const forwarded = String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim();
  return forwarded || String(req.headers['x-real-ip'] ?? '') || req.socket?.remoteAddress || 'unknown';
}

/** True when this address has made more than `perMinute` requests in the last 60 s (per `scope`, so one endpoint's
 *  traffic does not use up another's allowance when they share a process, as on the self-hosted server). */
export function rateLimited(req, perMinute, now = Date.now(), scope = '') {
  const ip = scope + clientAddress(req);
  const recent = (hits.get(ip) ?? []).filter(t => now - t < 60_000);
  // Refused requests are not counted, so a client that waits and retries gets through as soon as it may.
  const limited = recent.length >= perMinute;
  if (!limited) recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.length || now - v.at(-1) >= 60_000) hits.delete(k);
  return limited;
}

// One shared budget per function instance, below the provider's whole-account limit (Groq Whisper: 20 a minute),
// so a burst from many tailors, judges or a script gets a quick “busy” and the browser fallback instead of
// using up the account. Best effort: each instance counts on its own; the Vercel firewall rule is the hard cap.
const global = new Map();
export function overBudget(name, perMinute, now = Date.now()) {
  const recent = (global.get(name) ?? []).filter(t => now - t < 60_000);
  const over = recent.length >= perMinute;
  if (!over) recent.push(now);
  global.set(name, recent);
  return over;
}
export function resetRateLimits() { hits.clear(); global.clear(); }
