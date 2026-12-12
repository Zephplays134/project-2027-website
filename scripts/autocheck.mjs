// Automatic checks for the Project 2027 answer key.
// Runs on a GitHub Actions schedule (every 30 minutes) and commits a fresh
// snapshot to data/checks.json, which the website loads for an instant first
// paint before its own in-browser live refresh takes over.
const UNIVERSE = 5897329101;   // Cruise Ship Simulator
const GROUP    = 4795028;      // Tableboard Studios
const DEV_GROUP = 7714371;     // Tableboard Studios Development (invite-only dev group)
const P2027_TEST_UNIVERSE  = 9312735138;   // Project 2027 Testing Server (Tableboard Studios Development 7714371)
const P2027_TEST_PLACE     = 107818503696653; // Project 2027 Testing Server place ID
const P2027_BUILD_UNIVERSE = 10764157170;  // Project 2027 Build System Development
const P2026_DEV_UNIVERSE   = 10762906811;  // P26 Ship Handling Development Place
const CSS_TEST_UNIVERSE    = 5897327079;   // Cruise Ship Simulator Testing Server
const PLACE_EXISTS = false;    // manual override floor; auto-detection flips YEAH live when ready

async function j(url){
  const mirrors = [url];
  const direct = url.replace(/\.roproxy\.com/, '.roblox.com');
  if (direct !== url) mirrors.push(direct);
  mirrors.push('https://api.allorigins.win/raw?url=' + encodeURIComponent(direct));
  for (let t = 0; t < 3; t++){
    for (const u of mirrors){
      try {
        const r = await fetch(u, {headers: {'User-Agent': 'project-2027-website-autocheck'}});
        if (r.ok) return await r.json();
      } catch (e) {}
    }
    await new Promise(r => setTimeout(r, 800 * (t + 1) + Math.floor(Math.random() * 400)));
  }
  return null;
}

function extractProject2027PlaceId(desc){
  if (!desc) return null;
  const currentSection = desc.split(/discontinued games/i)[0];
  const idx = currentSection.search(/project\s*2027/i);
  if (idx === -1) return null;
  const slice = currentSection.slice(idx, idx + 280).split(/\r?\n\s*\r?\n|\r?\n-{4,}|\r?\n-\s*[A-Z]/)[0];
  const m = slice.match(/roblox\.com\/games\/(\d{5,20})/i);
  return m ? m[1] : null;
}

async function checkPlaceAvailability(placeId){
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch(`https://www.roblox.com/games/${placeId}`, {
      signal: ctl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; project-2027-website-autocheck/2.0)',
        'Accept': 'text/html'
      }
    });
    clearTimeout(timer);
    if (!r.ok) return null;
    const html = await r.text();
    const nameMatch = html.match(/data-place-name="([^"]*)"/i);
    const uniMatch = html.match(/data-universe-id="(\d+)"/i);
    const sellerMatch = html.match(/data-seller-id="(\d+)"/i);
    const sellerNameMatch = html.match(/data-seller-name="([^"]*)"/i);
    const hasUnavailableContainer = /id="game-details-unavailable-container"/i.test(html);
    const placeName = nameMatch ? nameMatch[1] : null;
    const sellerId = sellerMatch ? Number(sellerMatch[1]) : 0;
    const unavailable = hasUnavailableContainer || placeName === '[TITLE UNAVAILABLE]' || sellerId === 0;
    return {
      placeId: String(placeId),
      universeId: uniMatch ? Number(uniMatch[1]) : null,
      placeName,
      sellerId,
      sellerName: sellerNameMatch ? sellerNameMatch[1] : '',
      unavailable,
      ready: Boolean(placeName && placeName !== '[TITLE UNAVAILABLE]' && !hasUnavailableContainer && sellerId > 0),
      checkedAt: new Date().toISOString()
    };
  } catch (e) {
    return null;
  }
}

function daysAgo(iso){ return (Date.now() - new Date(iso).getTime()) / 86400000; }
function fmtDate(iso){
  try { return new Date(iso).toLocaleDateString('en-US', {month:'short', day:'numeric', year:'numeric'}); }
  catch (e) { return iso; }
}

const pause = (ms) => new Promise(r => setTimeout(r, ms));
const groups2 = await j(`https://groups.roproxy.com/v2/groups?groupIds=${GROUP}`).then(x => x && x.data && x.data[0]);
await pause(350);
const devGroupInfo = await j(`https://groups.roproxy.com/v1/groups/${DEV_GROUP}`);
await pause(350);
const devGamesRes = await j(`https://games.roproxy.com/v2/groups/${DEV_GROUP}/games?accessFilter=1&limit=50&sortOrder=Desc`);
const devGamesList = devGamesRes && Array.isArray(devGamesRes.data) ? devGamesRes.data : [];
await pause(350);
const ggames = await j(`https://games.roproxy.com/v2/groups/${GROUP}/games?accessFilter=1&limit=50&sortOrder=Desc`);
const mainGamesList = ggames && Array.isArray(ggames.data) ? ggames.data : [];

const discoveredIds = new Set([UNIVERSE, P2027_TEST_UNIVERSE, P2027_BUILD_UNIVERSE, P2026_DEV_UNIVERSE, CSS_TEST_UNIVERSE]);
for (const g of devGamesList.concat(mainGamesList)) {
  if (/project\s*2027|p27/i.test(g.name || '') || (g.updated && daysAgo(g.updated) < 14)) {
    discoveredIds.add(g.id);
  }
}
const uIds = Array.from(discoveredIds).slice(0, 30).join(',');
await pause(350);
const uDataRaw = await j(`https://games.roproxy.com/v1/games?universeIds=${uIds}`).then(x => (x && Array.isArray(x.data)) ? x.data : []);
const validUni = (u) => u && u.name !== '[TITLE UNAVAILABLE]' && (!u.updated || !String(u.updated).startsWith('0001-'));
const uData = uDataRaw.filter(validUni);
const games = uData.find(u => u.id === UNIVERSE) || null;
const pickDev = (u) => u ? {
  id: u.id, rootPlaceId: u.rootPlaceId, name: u.name, description: u.description ?? null,
  price: u.price ?? null, updated: u.updated || null, created: u.created || null,
  visits: u.visits ?? null, playing: u.playing ?? null, favoritedCount: u.favoritedCount ?? null,
  maxPlayers: u.maxPlayers ?? null
} : null;
const devServers = uData.length ? {
  p2027Testing: pickDev(uData.find(x => x.id === P2027_TEST_UNIVERSE)),
  p2027Build: pickDev(uData.find(x => x.id === P2027_BUILD_UNIVERSE)),
  p2026Dev: pickDev(uData.find(x => x.id === P2026_DEV_UNIVERSE)),
  cssTesting: pickDev(uData.find(x => x.id === CSS_TEST_UNIVERSE)),
  discovered2027: uData.filter(x => /project\s*2027|p27/i.test(x.name || '')).map(pickDev)
} : null;
await pause(300);
const badgesRes = await j(`https://badges.roproxy.com/v1/universes/${P2027_TEST_UNIVERSE}/badges?limit=25`);
const badges2027 = badgesRes && Array.isArray(badgesRes.data) ? badgesRes.data.map(b => ({ id: b.id, name: b.name, description: b.description || '' })) : [];
await pause(350);
const groups1 = await j(`https://groups.roproxy.com/v1/groups/${GROUP}`);

const extractedPlaceId = extractProject2027PlaceId(groups2 && groups2.description);
const targetPlaceId = extractedPlaceId || String((devServers && devServers.p2027Testing && devServers.p2027Testing.rootPlaceId) || P2027_TEST_PLACE);
await pause(250);
const placeCheck = await checkPlaceAvailability(targetPlaceId);
await pause(250);
const pubServersRes = await j(`https://games.roblox.com/v1/games/${targetPlaceId}/servers/Public?limit=10`);
const pubServerCount = pubServersRes && Array.isArray(pubServersRes.data) ? pubServersRes.data.length : 0;
const p27tsDesc = devServers && devServers.p2027Testing && devServers.p2027Testing.description ? devServers.p2027Testing.description : '';
const ndaDropped = Boolean(p27tsDesc) && !/\bNDA\b/i.test(p27tsDesc);
const mainGroupPublished = mainGamesList.some(g => /project\s*2027|p27/i.test(g.name || ''));
const readinessSignals = {
  placePagePlayable: Boolean(placeCheck && placeCheck.ready),
  mainGroupPublished,
  descriptionHasGameLink: Boolean(extractedPlaceId),
  ndaDroppedAndServersLive: Boolean(ndaDropped && pubServerCount > 0)
};
const autoReady = Boolean(
  readinessSignals.placePagePlayable ||
  readinessSignals.mainGroupPublished ||
  readinessSignals.descriptionHasGameLink ||
  readinessSignals.ndaDroppedAndServersLive
);
const readiness = {
  ready: autoReady,
  unavailable: placeCheck ? placeCheck.unavailable : !autoReady,
  placeId: targetPlaceId,
  placeName: placeCheck ? placeCheck.placeName : null,
  sellerId: placeCheck ? placeCheck.sellerId : 0,
  sellerName: placeCheck ? placeCheck.sellerName : '',
  pubServerCount,
  signals: readinessSignals,
  checkedAt: new Date().toISOString()
};

// testing server watch: a private test place is invisible to every public API,
// so the watch reads the group public/unlisted game list and flags anything
// new against the previous snapshot baseline, test-named, or touched recently
let testing = null;
if (ggames && Array.isArray(ggames.data)){
  const fsT = await import("node:fs");
  let prevKnown = null;
  let prevDevKnown = null;
  try {
    const prev = JSON.parse(fsT.readFileSync("data/checks.json", "utf8"));
    if (prev && prev.testing && Array.isArray(prev.testing.knownIds)) prevKnown = prev.testing.knownIds;
    if (prev && prev.testing && prev.testing.devGroup && Array.isArray(prev.testing.devGroup.knownIds)) prevDevKnown = prev.testing.devGroup.knownIds;
  } catch (e) {}
  const flagged = [];
  let p2026Match = null;
  let legacyTestCount = 0;
  for (const g of ggames.data){
    const name = g.name || "";
    const recent = g.updated && daysAgo(g.updated) < 3;
    const testy = /(project\s*202[7]|\btest\b|\bbeta\b)/i.test(name);
    const isNew = prevKnown && !prevKnown.includes(g.id);
    if (/project\s*2026/i.test(name)) p2026Match = g;
    if (g.id !== UNIVERSE && /\b(testing\s*server|testing\s*grounds|test\s*ship)\b/i.test(name)) legacyTestCount++;
    if (g.id !== UNIVERSE && (recent || isNew)) flagged.push({id: g.id, name: g.name, updated: g.updated || null, newOne: !!isNew, testNamed: !!testy});
  }
  const devFlagged = [];
  for (const g of devGamesList) {
    const isNewDev = prevDevKnown && !prevDevKnown.includes(g.id);
    const is2027 = /project\s*2027|p27/i.test(g.name || '');
    if (isNewDev || is2027) devFlagged.push({id: g.id, name: g.name, updated: g.updated || null, created: g.created || null, newOne: !!isNewDev, is2027});
  }
  const p2026Status = p2026Match
    ? (p2026Match.updated && daysAgo(p2026Match.updated) < 3 ? "ACTIVE" : "LISTED")
    : (games && games.updated ? "SHIPPED" : "NOT PUBLIC");
  const p2026Detail = p2026Match
    ? `Found universe "${p2026Match.name}" (ID ${p2026Match.id})${p2026Match.updated ? `, last updated ${fmtDate(p2026Match.updated)}` : ""}.`
    : `No separate public Project 2026 testing server is active across the ${ggames.data.length} group universes — Project 2026 (Spirit class & Safety Systems) has shipped into Cruise Ship Simulator${games && games.updated ? ` (updated ${fmtDate(games.updated)})` : ""}. ${legacyTestCount} older test places on the group remain inactive.`;
  testing = {
    universeCount: ggames.data.length,
    knownIds: ggames.data.map(g => g.id),
    flagged,
    status: flagged.length ? "SIGNAL" : "NO PUBLIC SIGNAL",
    readiness,
    project2026: {
      status: p2026Status,
      detail: p2026Detail,
      legacyTestCount
    },
    devGroup: devGroupInfo ? {
      id: DEV_GROUP,
      name: devGroupInfo.name,
      memberCount: devGroupInfo.memberCount ?? null,
      description: devGroupInfo.description ?? null,
      universeCount: devGamesList.length,
      knownIds: devGamesList.map(g => g.id),
      flagged: devFlagged
    } : null,
    devServers,
    badges2027,
    games: ggames.data.slice(0, 50).map(g => ({id: g.id, name: g.name, updated: g.updated || null})),
    devGames: devGamesList.slice(0, 25).map(g => ({id: g.id, name: g.name, updated: g.updated || null, created: g.created || null}))
  };
}

const checks = [];
let description = null;

if (groups2 && groups2.description){
  description = groups2.description;
  const has2027 = /project\s*2027/i.test(description);
  const currentPart = description.split(/discontinued games/i)[0];
  const inCurrent = /project\s*2027/i.test(currentPart);
  checks.push({id:'desc', title:'Group description on Roblox',
    detail:`The Tableboard Studios group description${has2027 ? ' mentions Project 2027' : ' does not mention Project 2027'}.`,
    state: has2027 ? 'yes' : 'no', src:'groups ·v2 description (auto)'});
  checks.push({id:'current', title:'Listed under Current Games',
    detail: inCurrent ? 'It is listed under Current Games (not discontinued).' : 'It is not listed under Current Games.',
    state: inCurrent ? 'yes' : 'no', src:'groups ·v2 description (auto)'});
} else {
  checks.push({id:'desc', title:'Group description on Roblox', detail:'Could not read the group description on this run.', state:'wait'});
  checks.push({id:'current', title:'Listed under Current Games', detail:'Could not read the group description on this run.', state:'wait'});
}

let updatedNote = '';
if (games && games.updated){
  const fresh = daysAgo(games.updated) < 14;
  updatedNote = fresh ? 'under 2 weeks ago' : Math.round(daysAgo(games.updated)) + ' days ago';
  checks.push({id:'active', title:'The studio is actively building',
    detail:`Cruise Ship Simulator last updated ${fmtDate(games.updated)}${fresh ? ' — under two weeks ago, the studio is actively building.' : '.'}`,
    state: fresh ? 'yes' : 'no', src:'games ·v1 (auto)'});
  if (games.playing != null){
    checks.push({id:'community', title:'Players are on right now',
      detail:`${games.playing.toLocaleString('en-US')} players in Cruise Ship Simulator on this automatic run${games.playing > 0 ? ' — the community is live.' : ' — quiet at this moment.'}`,
      state: games.playing > 0 ? 'yes' : 'no', src:'games ·v1 (auto)'});
  } else {
    checks.push({id:'community', title:'Players are on right now', detail:'The game data on this run carried no live player count.', state:'wait'});
  }
} else {
  checks.push({id:'active', title:'The studio is actively building', detail:'Could not read the game data on this run.', state:'wait'});
  checks.push({id:'community', title:'Players are on right now', detail:'Could not read the player count on this run.', state:'wait'});
}

checks.push({id:'tease', title:'The studio announced it themselves',
  detail:'Lead Developer & CEO Bryce_TBS announced it in the Tableboard Studios Discord on Dec 11, 2026: "Are you ready for our next project? We sure are!" — credits @gt_awsomejos and @Dxrq1 (Senior Developers), @Game Development Pings tagged.',
  state:'yes', src:'TBS Discord · forwarded (static)'});
if (groups1 && groups1.memberCount != null){
  checks.push({id:'group', title:'The Tableboard Studios group is active',
    detail:`${groups1.memberCount.toLocaleString('en-US')} members in the Tableboard Studios Roblox group${groups2 && groups2.created ? ', founded ' + fmtDate(groups2.created) : ''} — an active studio with the audience ready for its next project.`,
    state: groups1.memberCount > 0 ? 'yes' : 'no', src:'groups ·v1 members (auto)'});
} else {
  checks.push({id:'group', title:'The Tableboard Studios group is active', detail:'Could not read the member count on this run.', state:'wait'});
}

// four-way answer: YEAH when description yes AND (PLACE_EXISTS || autoReady); YES when description
// yes; MAYBE when description dropped but 2+ other checks yes; NO otherwise
const desc = checks.find(c => c.id === 'desc');
const yesCount = checks.filter(c => c.state === 'yes').length;
const total = checks.length;
let answer = 'UNKNOWN';
if (desc && desc.state !== 'wait'){
  if (desc.state === 'yes' && (PLACE_EXISTS || autoReady)) answer = 'YEAH';
  else if (desc.state === 'yes') answer = 'YES';
  else if (yesCount >= 2) answer = 'MAYBE';
  else answer = 'NO';
}

const snapshot = {
  checked_at: new Date().toISOString(),
  runner: 'github-actions',
  answer, yesCount, total,
  description,
  testing,
  readiness,
  stats: games ? {
    visits: games.visits ?? null, playing: games.playing ?? null,
    favs: games.favoritedCount ?? null,
    members: (groups1 && groups1.memberCount) ?? null,
    updated: games.updated ?? null, updatedNote,
    created: (groups2 && groups2.created) ?? null
  } : null,
  checks
};

const fs = await import('node:fs');

// previous snapshot is read BEFORE it is overwritten, so the signal log can diff
let prevSnap = null;
try { prevSnap = JSON.parse(fs.readFileSync('data/checks.json', 'utf8')); } catch (e) {}

// growth history: one dated point per day, feeding the momentum charts
const today = new Date().toISOString().slice(0, 10);
let history = [];
try { const h = JSON.parse(fs.readFileSync('data/history.json', 'utf8')); if (Array.isArray(h)) history = h; } catch (e) {}
const point = {
  date: today, at: snapshot.checked_at, answer,
  visits: snapshot.stats ? (snapshot.stats.visits ?? null) : null,
  members: snapshot.stats ? (snapshot.stats.members ?? null) : null,
  playing: snapshot.stats ? (snapshot.stats.playing ?? null) : null,
  favs: snapshot.stats ? (snapshot.stats.favs ?? null) : null
};
const hi = history.findIndex(h => h.date === today);
if (hi >= 0) history[hi] = point; else history.push(point);
history.sort((a, b) => (a.date < b.date ? -1 : 1));
if (history.length > 180) history = history.slice(-180);

function spanDelta(key){
  const pts = history.filter(x => x[key] != null);
  if (pts.length < 2) return null;
  const days = Math.max(1, Math.round((new Date(pts[pts.length - 1].date) - new Date(pts[0].date)) / 86400000));
  const delta = pts[pts.length - 1][key] - pts[0][key];
  return { delta, perDay: Math.round(delta / days), days, from: pts[0][key], to: pts[pts.length - 1][key] };
}
snapshot.momentum = { since: history[0].date, points: history.length, visits: spanDelta('visits'), members: spanDelta('members') };

fs.writeFileSync('data/checks.json', JSON.stringify(snapshot, null, 2));
fs.writeFileSync('data/history.json', JSON.stringify(history, null, 2));

// signal log: diff this run against the previous snapshot, record every real change
const events = [];
try { const e = JSON.parse(fs.readFileSync('data/events.json', 'utf8')); if (e && Array.isArray(e.events)) events.push(...e.events); } catch (e) {}
const pushEvent = (kind, text) => { if (text) events.unshift({ at: snapshot.checked_at, kind, text }); };
if (prevSnap){
  const STATES = ['YEAH', 'YES', 'MAYBE', 'NO'];
  if (prevSnap.answer && prevSnap.answer !== snapshot.answer && STATES.includes(prevSnap.answer) && STATES.includes(snapshot.answer)){
    pushEvent('answer', 'The automatic answer moved from ' + prevSnap.answer + ' to ' + snapshot.answer + '.');
  }
  if (prevSnap.description && snapshot.description && prevSnap.description !== snapshot.description){
    pushEvent('description', 'The Tableboard Studios group description changed on Roblox.');
  }
  if (prevSnap.testing && testing){
    const prevIds = new Set(prevSnap.testing.knownIds || []);
    const seenNew = new Set();
    for (const g of (testing.games || [])){
      if (!prevIds.has(g.id) && !seenNew.has(g.id)){ seenNew.add(g.id); pushEvent('universe', 'New universe on the studio group: "' + g.name + '".'); }
    }
    if (testing.devGroup && prevSnap.testing.devGroup){
      const prevDevIds = new Set(prevSnap.testing.devGroup.knownIds || []);
      for (const g of (testing.devGroup.flagged || [])){
        if (g.newOne && !prevDevIds.has(g.id) && !seenNew.has(g.id)){ seenNew.add(g.id); pushEvent('devgroup', 'New universe on the dev group: "' + g.name + '".'); }
      }
    }
  }
  if (prevSnap.stats && snapshot.stats){
    const memA = prevSnap.stats.members, memB = snapshot.stats.members;
    if (memA != null && memB != null){
      const a = Math.floor(memA / 1000), b = Math.floor(memB / 1000);
      if (b > a) pushEvent('milestone', 'The Tableboard Studios group passed ' + (b * 1000).toLocaleString('en-US') + ' members.');
    }
    const visA = prevSnap.stats.visits, visB = snapshot.stats.visits;
    if (visA != null && visB != null){
      const a = Math.floor(visA / 100000), b = Math.floor(visB / 100000);
      if (b > a) pushEvent('milestone', 'Cruise Ship Simulator passed ' + (b * 100000).toLocaleString('en-US') + ' visits.');
    }
  }
  if (prevSnap.readiness && readiness && prevSnap.readiness.ready !== readiness.ready){
    pushEvent('ready', readiness.ready ? 'A launch signal flipped on: a Project 2027 place is publicly playable.' : 'A launch signal flipped off again.');
  }
}
while (events.length > 100) events.pop();
fs.writeFileSync('data/events.json', JSON.stringify({ updated: snapshot.checked_at, events }, null, 2));
console.log(`answer=${answer} ${yesCount}/${total} checks say yes; autoReady=${autoReady} (unavailable=${readiness.unavailable}); testing=${testing ? testing.status + ' (' + testing.universeCount + ' universes, ' + testing.flagged.length + ' flagged)' : 'unavailable'}; history=${history.length}d, signals=${events.length}; snapshot written.`);
