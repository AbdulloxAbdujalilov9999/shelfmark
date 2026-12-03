// Shelfmark service worker: the app shell works offline; book search and sync always go to the network.
const VERSION = 'shelfmark-v4';
const SHELL = ['/', '/index.html', '/styles.css', '/app.js', '/config.js', '/catalog.json', '/icon.svg', '/manifest.webmanifest',
  '/vendor/preact.umd.js', '/vendor/hooks.umd.js', '/vendor/htm.umd.js', '/vendor/supabase.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION && !k.startsWith('covers')).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // book covers: cache-first so your shelf looks right offline
  if (/covers\.openlibrary\.org|books\.google\.com|googleusercontent\.com/.test(url.hostname)) {
    e.respondWith(caches.open('covers-v1').then(async c => {
      const hit = await c.match(req);
      if (hit) return hit;
      try { const res = await fetch(req); if (res.ok || res.type === 'opaque') c.put(req, res.clone()); return res; } catch (err) { return hit || Response.error(); }
    }));
    return;
  }
  // fonts: cache-first
  if (/fonts\.(googleapis|gstatic)\.com/.test(url.hostname)) {
    e.respondWith(caches.open(VERSION).then(async c => (await c.match(req)) || fetch(req).then(res => { c.put(req, res.clone()); return res; })));
    return;
  }
  if (url.origin !== location.origin) return;
  // app files: network first (so updates land right away), cache as fallback
  e.respondWith(fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req).then(r => r || caches.match('/index.html'))));
});
