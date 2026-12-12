// Automatic checks for the Project 2027 answer key.
// Runs on a GitHub Actions schedule (every 30 minutes) and commits a fresh
// snapshot to data/checks.json, which the website loads for an instant first
// paint before its own in-browser live refresh takes over.
const UNIVERSE = 5897329101;   // Cruise Ship Simulator
const GROUP    = 4795028;      // Tableboard Studios
const P2027_TEST_UNIVERSE  = 9312735138;   // Project 2027 Testing Server (Tableboard Studios Development 7714371)
const P2027_BUILD_UNIVERSE = 10764157170;  // Project 2027 Build System Development
const P2026_DEV_UNIVERSE   = 10762906811;  // P26 Ship Handling Development Place
const CSS_TEST_UNIVERSE    = 5897327079;   // Cruise Ship Simulator Testing Server
const PLACE_EXISTS = false;    // dated manual verification; drives YEAH, not a check row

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

function daysAgo(iso){ return (Date.now() - new Date(iso).getTime()) / 86400000; }
function fmtDate(iso){
  try { return new Date(iso).toLocaleDateString('en-US', {month:'short', day:'numeric', year:'numeric'}); }
  catch (e) { return iso; }
}

const pause = (ms) => new Promise(r => setTimeout(r, ms));
const groups2 = await j(`https://groups.roproxy.com/v2/groups?groupIds=${GROUP}`).then(x => x && x.data && x.data[0]);
await pause(400);
const uIds = [UNIVERSE, P2027_TEST_UNIVERSE, P2027_BUILD_UNIVERSE, P2026_DEV_UNIVERSE, CSS_TEST_UNIVERSE].join(',');
const uData = await j(`https://games.roproxy.com/v1/games?universeIds=${uIds}`).then(x => (x && Array.isArray(x.data)) ? x.data : []);
const games = uData.find(u => u.id === UNIVERSE) || null;
const pickDev = (id) => {
  const u = uData.find(x => x.id === id);
  return u ? { id: u.id, rootPlaceId: u.rootPlaceId, name: u.name, updated: u.updated || null, created: u.created || null, visits: u.visits ?? null, playing: u.playing ?? null, favoritedCount: u.favoritedCount ?? null, maxPlayers: u.maxPlayers ?? null } : null;
};
const devServers = uData.length ? {
  p2027Testing: pickDev(P2027_TEST_UNIVERSE),
  p2027Build: pickDev(P2027_BUILD_UNIVERSE),
  p2026Dev: pickDev(P2026_DEV_UNIVERSE),
  cssTesting: pickDev(CSS_TEST_UNIVERSE)
} : null;
await pause(400);
const groups1 = await j(`https://groups.roproxy.com/v1/groups/${GROUP}`);

await pause(400);
const ggames = await j(`https://games.roproxy.com/v2/groups/${GROUP}/games?accessFilter=1&limit=50&sortOrder=Desc`);

// testing server watch: a private test place is invisible to every public API,
// so the watch reads the group public/unlisted game list and flags anything
// new against the previous snapshot baseline, test-named, or touched recently
let testing = null;
if (ggames && Array.isArray(ggames.data)){
  const fsT = await import("node:fs");
  let prevKnown = null;
  try {
    const prev = JSON.parse(fsT.readFileSync("data/checks.json", "utf8"));
    if (prev && prev.testing && Array.isArray(prev.testing.knownIds)) prevKnown = prev.testing.knownIds;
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
    project2026: {
      status: p2026Status,
      detail: p2026Detail,
      legacyTestCount
    },
    devServers,
    games: ggames.data.slice(0, 50).map(g => ({id: g.id, name: g.name, updated: g.updated || null}))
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

// four-way answer: YEAH when description yes AND place yes; YES when description
// yes; MAYBE when description dropped but 2+ other checks yes; NO otherwise
const desc = checks.find(c => c.id === 'desc');
const yesCount = checks.filter(c => c.state === 'yes').length;
const total = checks.length;
let answer = 'UNKNOWN';
if (desc && desc.state !== 'wait'){
  if (desc.state === 'yes' && PLACE_EXISTS) answer = 'YEAH';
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
fs.writeFileSync('data/checks.json', JSON.stringify(snapshot, null, 2));
console.log(`answer=${answer} ${yesCount}/${total} checks say yes; testing=${testing ? testing.status + ' (' + testing.universeCount + ' universes, ' + testing.flagged.length + ' flagged)' : 'unavailable'}; snapshot written.`);
