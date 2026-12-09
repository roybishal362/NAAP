// Naap offline shell. The book itself lives in IndexedDB on the phone; this only makes sure the app opens with no network.
// - Pages: network first (a new deploy shows up at once), the cached shell when offline.
// - /assets/* (hashed, never change): cache first, kept to the newest 40 files.
// - /api/*: never cached and never touched (voice, Ask, speech must be live or fail honestly).
const SHELL = 'naap-shell-brand-v4';
// The production build inserts the current route chunks, including the fitting, landing and sample workspace.
const BUILD_ASSETS = [];
const ASSETS = 'naap-assets-v1';
const PRECACHE = ['/', '/site.webmanifest', '/favicon.svg', '/icon-192.png', '/brand/signature.svg', '/brand/signature-compact.svg', '/brand/signature-compact-inverse.svg', '/brand/signature-print.svg', '/brand/signature-inverse.svg', '/brand/mark.svg', '/brand/compact.svg', '/brand/compact-inverse.svg', '/brand/emblem.webp', '/icons.svg', '/fitting-audio.js'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then(async (c) => {
    await c.addAll(PRECACHE);
    // Cache the scripts, styles and fonts the current page needs, so the very first offline open works.
    const html = await (await c.match('/')).text();
    const urls = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
    if (urls.length) await (await caches.open(ASSETS)).addAll([...new Set([...urls, ...BUILD_ASSETS])]);
  }).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('naap-') && k !== SHELL && k !== ASSETS).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function trim(cache, max) {
  const keys = await cache.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - max))) await cache.delete(k);
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return;

  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res.ok) { const c = await caches.open(SHELL); await c.put('/', res.clone()); }
        return res;
      } catch {
        return (await caches.match('/')) ?? new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
      }
    })());
    return;
  }

  if (url.pathname.startsWith('/assets/')) {
    e.respondWith((async () => {
      const hit = await caches.match(req, { ignoreVary: true });
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) { const c = await caches.open(ASSETS); await c.put(req, res.clone()); void trim(c, 40); }
      return res;
    })());
    return;
  }

  // Other same-origin files (icons, manifest, audio worklet): network first, cache as fallback.
  e.respondWith(fetch(req).then(async (res) => {
    if (res.ok) { const c = await caches.open(SHELL); await c.put(req, res.clone()); }
    return res;
  }).catch(async () => (await caches.match(req)) ?? Response.error()));
});
