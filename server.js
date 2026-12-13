const express = require('express');
const path = require('path');
const zlib = require('zlib');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const ROOT = __dirname;

app.disable('x-powered-by');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer-when-downgrade');
  next();
});

// ---- gzip for text responses ----------------------------------------------
// The page is one large HTML file, so compressing it is the single biggest
// load-time win. Buffers text-ish bodies and sends them gzipped; binary
// payloads (video, images) stream through untouched.
const TEXTUAL = /^(text\/|application\/(json|javascript|xml|x-javascript)|image\/svg\+xml)/i;

app.use((req, res, next) => {
  if (!/\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''))) return next();
  const originalWrite = res.write;
  const originalEnd = res.end;
  const chunks = [];
  let mode = null; // null = undecided, 'buffer' = collect, 'raw' = pass through

  function restore() {
    res.write = originalWrite;
    res.end = originalEnd;
  }

  function decide() {
    mode = TEXTUAL.test(String(res.getHeader('Content-Type') || '')) ? 'buffer' : 'raw';
    if (mode === 'raw') restore();
    return mode;
  }

  function collect(chunk, encoding) {
    if (Buffer.isBuffer(chunk)) chunks.push(chunk);
    else chunks.push(Buffer.from(chunk, typeof encoding === 'string' ? encoding : 'utf8'));
  }

  res.write = function (chunk, encoding, cb) {
    if (chunk == null) return originalWrite.call(res, chunk, encoding, cb);
    if (!mode && decide() === 'raw') return originalWrite.call(res, chunk, encoding, cb);
    if (mode === 'raw') return originalWrite.call(res, chunk, encoding, cb);
    collect(chunk, encoding);
    const done = typeof encoding === 'function' ? encoding : cb;
    if (typeof done === 'function') process.nextTick(done);
    return true;
  };

  res.end = function (chunk, encoding, cb) {
    if (typeof chunk === 'function') { cb = chunk; chunk = null; encoding = undefined; }
    if (typeof encoding === 'function') { cb = encoding; encoding = undefined; }
    if (chunk != null) {
      if (!mode && decide() === 'raw') return originalEnd.call(res, chunk, encoding, cb);
      if (mode === 'raw') return originalEnd.call(res, chunk, encoding, cb);
      collect(chunk, encoding);
    }
    if (mode !== 'buffer') { restore(); return originalEnd.call(res, cb); }
    restore();
    const body = Buffer.concat(chunks);
    // Tiny or already-encoded bodies are not worth a gzip round trip.
    if (body.length < 1024 || res.getHeader('Content-Encoding')) return originalEnd.call(res, body, cb);
    const gz = zlib.gzipSync(body, { level: 6 });
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Content-Length', gz.length);
    res.setHeader('Vary', 'Accept-Encoding');
    return originalEnd.call(res, gz, cb);
  };

  next();
});

// Per-IP ceiling on the proxy routes so one runaway client cannot hammer Roblox
// through this server. Purely in-memory: restarting the service resets it.
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX = 180;
const rateBuckets = new Map();

function rateLimit(req, res, next) {
  const now = Date.now();
  const key = req.ip || 'unknown';
  const bucket = rateBuckets.get(key);
  if (!bucket || now - bucket.start > RATE_WINDOW_MS) {
    if (rateBuckets.size > 5000) rateBuckets.clear();
    rateBuckets.set(key, { start: now, count: 1 });
    return next();
  }
  bucket.count += 1;
  if (bucket.count > RATE_MAX) {
    res.setHeader('Retry-After', String(Math.ceil((RATE_WINDOW_MS - (now - bucket.start)) / 1000)));
    return res.status(429).json({ error: 'Too many requests' });
  }
  next();
}

app.use('/api/', rateLimit);

app.use((req, res, next) => {
  if (
    req.path === '/server.js' ||
    req.path === '/package.json' ||
    req.path === '/package-lock.json' ||
    req.path.startsWith('/scripts/') ||
    req.path.startsWith('/node_modules/')
  ) {
    return res.status(404).send('Not found');
  }
  next();
});

const ALLOWED_ROBLOX_HOSTS = new Set([
  'games.roblox.com',
  'groups.roblox.com',
  'badges.roblox.com',
  'thumbnails.roblox.com',
  'games.roproxy.com',
  'groups.roproxy.com',
  'badges.roproxy.com',
  'thumbnails.roproxy.com',
]);

const apiCache = new Map();
const CACHE_TTL_MS = 20000;

function trimCache() {
  if (apiCache.size > 200) apiCache.delete(apiCache.keys().next().value);
}

// One upstream read per cache key at a time: concurrent page loads share it.
const inflight = new Map();

function revalidate(key, loader) {
  const pending = inflight.get(key);
  if (pending) return pending;
  const run = Promise.resolve()
    .then(loader)
    .then((data) => {
      if (data) apiCache.set(key, { at: Date.now(), data });
      trimCache();
      return data;
    })
    .catch(() => null)
    .finally(() => inflight.delete(key));
  inflight.set(key, run);
  return run;
}

const isMaskedRobloxPayload = (d) =>
  d && Array.isArray(d.data) && d.data.some(
    (item) => item && (item.name === '[TITLE UNAVAILABLE]' || (typeof item.updated === 'string' && item.updated.startsWith('0001-')))
  );

async function fetchUpstream(candidates) {
  for (const target of candidates) {
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 7000);
      const upstream = await fetch(target, {
        signal: ctl.signal,
        headers: { 'User-Agent': 'project-2027-tracker/2.0' },
      });
      clearTimeout(timer);
      if (upstream.ok) {
        const data = await upstream.json();
        if (isMaskedRobloxPayload(data)) continue;
        return data;
      }
    } catch {
      // try next candidate
    }
  }
  return null;
}

async function fetchPlace(placeId) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 7000);
  try {
    const upstream = await fetch(`https://www.roblox.com/games/${placeId}`, {
      signal: ctl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; project-2027-tracker/2.0)',
        'Accept': 'text/html'
      }
    });
    if (!upstream.ok) return null;
    const html = await upstream.text();
    const nameMatch = html.match(/data-place-name="([^"]*)"/i);
    const uniMatch = html.match(/data-universe-id="(\d+)"/i);
    const sellerMatch = html.match(/data-seller-id="(\d+)"/i);
    const sellerNameMatch = html.match(/data-seller-name="([^"]*)"/i);
    const hasUnavailableContainer = /id="game-details-unavailable-container"/i.test(html);
    const placeName = nameMatch ? nameMatch[1] : null;
    const sellerId = sellerMatch ? Number(sellerMatch[1]) : 0;
    return {
      placeId,
      universeId: uniMatch ? Number(uniMatch[1]) : null,
      placeName,
      sellerId,
      sellerName: sellerNameMatch ? sellerNameMatch[1] : '',
      unavailable: hasUnavailableContainer || placeName === '[TITLE UNAVAILABLE]' || sellerId === 0,
      ready: Boolean(placeName && placeName !== '[TITLE UNAVAILABLE]' && !hasUnavailableContainer && sellerId > 0),
      checkedAt: new Date().toISOString()
    };
  } finally {
    clearTimeout(timer);
  }
}

// Stale-while-revalidate: a cached answer is returned immediately even past its
// TTL, and the refresh happens behind the response.
function serveCached(res, key, loader) {
  const cached = apiCache.get(key);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    res.setHeader('X-Cache', 'HIT');
    res.json(cached.data);
    return Promise.resolve(cached.data);
  }
  if (cached) {
    res.setHeader('X-Cache', 'STALE');
    res.json(cached.data);
    revalidate(key, loader).catch(() => {});
    return Promise.resolve(cached.data);
  }
  return revalidate(key, loader).then((data) => {
    if (!data) {
      res.status(502).json({ error: 'Upstream unavailable' });
      return null;
    }
    res.setHeader('X-Cache', 'MISS');
    res.json(data);
    return data;
  });
}

app.get('/api/roblox', async (req, res) => {
  const raw = typeof req.query.url === 'string' ? req.query.url : '';
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return res.status(400).json({ error: 'Invalid URL' });
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.username ||
    parsed.password ||
    parsed.port ||
    !ALLOWED_ROBLOX_HOSTS.has(parsed.hostname)
  ) {
    return res.status(403).json({ error: 'Host not allowed' });
  }

  const key = parsed.toString();
  const candidates = [key];
  if (parsed.hostname.endsWith('.roproxy.com')) {
    const direct = new URL(key);
    direct.hostname = parsed.hostname.replace(/\.roproxy\.com$/, '.roblox.com');
    candidates.push(direct.toString());
  }

  await serveCached(res, key, () => fetchUpstream(candidates));
});

app.get('/api/roblox-place', async (req, res) => {
  const placeId = typeof req.query.placeId === 'string' ? req.query.placeId.trim() : '';
  if (!/^\d{5,20}$/.test(placeId)) {
    return res.status(400).json({ error: 'Invalid placeId' });
  }
  await serveCached(res, 'place:' + placeId, () => fetchPlace(placeId));
});

app.use(express.static(ROOT, {
  dotfiles: 'ignore',
  setHeaders(res, filePath) {
    if (/\.(png|jpe?g|webp|gif|svg|ico|mp4|woff2?)$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'public, max-age=86400');
    } else {
      res.setHeader('Cache-Control', 'no-cache');
    }
  }
}));

app.get('*', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(ROOT, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`Server listening on http://${HOST}:${PORT}`);
});
