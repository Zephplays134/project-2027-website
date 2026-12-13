// Service worker: instant repeat loads for the Project 2027 tracker.
// Data JSONs are stale-while-revalidate (paint saved numbers immediately, then
// refresh in the background); navigations stay network-first; images and the
// teaser video are cache-first.
const CACHE = 'p27-power-v4';
const CORE = ['./tbs_logo.png', './data/checks.json', './data/history.json', './data/events.json'];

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

function store(req, r) {
  if (r && r.ok) {
    const copy = r.clone();
    caches.open(CACHE).then(c => c.put(req, copy));
  }
  return r;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // Saved data first, fresh data right behind it.
  if (url.pathname.endsWith('.json')) {
    e.respondWith(
      caches.match(req, { ignoreSearch: true }).then(hit => {
        const net = fetch(req).then(r => store(req, r)).catch(() => hit);
        return hit || net;
      })
    );
    return;
  }

  if (req.mode === 'navigate' || url.pathname.endsWith('.html')) {
    e.respondWith(
      fetch(req)
        .then(r => store(req, r))
        .catch(() => caches.match(req, { ignoreSearch: true }))
    );
    return;
  }

  e.respondWith(
    caches.match(req).then(hit => hit || fetch(req).then(r => store(req, r)))
  );
});
