const express = require('express');
const path = require('path');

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

function trimCache() {
  if (apiCache.size > 200) apiCache.delete(apiCache.keys().next().value);
}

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
  const cached = apiCache.get(key);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    res.setHeader('X-Cache', 'HIT');
    return res.json(cached.data);
  }

  const candidates = [key];
  if (parsed.hostname.endsWith('.roproxy.com')) {
    const direct = new URL(key);
    direct.hostname = parsed.hostname.replace(/\.roproxy\.com$/, '.roblox.com');
    candidates.push(direct.toString());
  }

  const isMaskedRobloxPayload = (d) =>
    d && Array.isArray(d.data) && d.data.some(
      (item) => item && (item.name === '[TITLE UNAVAILABLE]' || (typeof item.updated === 'string' && item.updated.startsWith('0001-')))
    );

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
        if (isMaskedRobloxPayload(data)) {
          continue;
        }
        apiCache.set(key, { at: Date.now(), data });
        if (apiCache.size > 60) {
          const oldest = apiCache.keys().next().value;
          apiCache.delete(oldest);
        }
        res.setHeader('X-Cache', 'MISS');
        return res.json(data);
      }
    } catch {
      // try next candidate
    }
  }
  if (cached) {
    res.setHeader('X-Cache', 'STALE');
    return res.json(cached.data);
  }
  return res.status(502).json({ error: 'Upstream unavailable' });
});

app.get('/api/roblox-place', async (req, res) => {
  const placeId = typeof req.query.placeId === 'string' ? req.query.placeId.trim() : '';
  if (!/^\d{5,20}$/.test(placeId)) {
    return res.status(400).json({ error: 'Invalid placeId' });
  }
  const cacheKey = 'place:' + placeId;
  const cached = apiCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    res.setHeader('X-Cache', 'HIT');
    return res.json(cached.data);
  }

  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 7000);
    const upstream = await fetch(`https://www.roblox.com/games/${placeId}`, {
      signal: ctl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; project-2027-tracker/2.0)',
        'Accept': 'text/html'
      }
    });
    clearTimeout(timer);
    if (!upstream.ok) {
      if (cached) return res.json(cached.data);
      return res.status(502).json({ error: 'Roblox page unavailable' });
    }
    const html = await upstream.text();
    const nameMatch = html.match(/data-place-name="([^"]*)"/i);
    const uniMatch = html.match(/data-universe-id="(\d+)"/i);
    const sellerMatch = html.match(/data-seller-id="(\d+)"/i);
    const sellerNameMatch = html.match(/data-seller-name="([^"]*)"/i);
    const hasUnavailableContainer = /id="game-details-unavailable-container"/i.test(html);
    const placeName = nameMatch ? nameMatch[1] : null;
    const sellerId = sellerMatch ? Number(sellerMatch[1]) : 0;
    const unavailable = hasUnavailableContainer || placeName === '[TITLE UNAVAILABLE]' || sellerId === 0;
    const data = {
      placeId,
      universeId: uniMatch ? Number(uniMatch[1]) : null,
      placeName,
      sellerId,
      sellerName: sellerNameMatch ? sellerNameMatch[1] : '',
      unavailable,
      ready: Boolean(placeName && placeName !== '[TITLE UNAVAILABLE]' && !hasUnavailableContainer && sellerId > 0),
      checkedAt: new Date().toISOString()
    };
    apiCache.set(cacheKey, { at: Date.now(), data });
    trimCache();
    res.setHeader('X-Cache', 'MISS');
    return res.json(data);
  } catch {
    if (cached) {
      res.setHeader('X-Cache', 'STALE');
      return res.json(cached.data);
    }
    return res.status(502).json({ error: 'Upstream unavailable' });
  }
});

app.use(express.static(ROOT, { dotfiles: 'ignore' }));

app.get('*', (_req, res) => {
  res.sendFile(path.join(ROOT, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`Server listening on http://${HOST}:${PORT}`);
});
