// Service worker: instant repeat loads for the Project 2027 tracker.
// Core files are precached; data JSONs and the page itself refresh network-first
// so the site never shows stale numbers when online.
const CACHE = 'p27-power-v1';
const CORE = ['./', './index.html', './tbs_logo.png', './data/checks.json'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || e.request.method !== 'GET') return;
  const p = url.pathname;
  const fresh = p.endsWith('.json') || p === '/' || p.endsWith('index.html');
  if (fresh){
    e.respondWith(
      fetch(e.request)
        .then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; })
        .catch(() => caches.match(e.request, { ignoreSearch: true }))
    );
    return;
  }
  e.respondWith(
    caches.match(e.request).then(hit => hit || fetch(e.request).then(r => {
      if (r.ok){ const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); }
      return r;
    }))
  );
});
