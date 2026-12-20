# Is Tableboard Studios making Project 2027?

The yes-or-no answer key for Roblox **Tableboard Studios** (developers of **Cruise Ship Simulator**) and their next project, **Project 2027**.

One file, plain HTML/CSS/JS, no build step. Open `index.html` and it answers the question live:

- **The overall YES/NO** comes from the Tableboard Studios Roblox group's own description. While it lists *Project 2027 (2027)* under Current Games, the page says **YES**. If that ever disappears, it says **NO** on its own.
- Every check in the answer key reads the **Roblox API in real time** from the browser (game stats, group description, member count), with a CORS-friendly mirror and a fallback.
- Live panel: visits, players right now, favorites, group members, last update, group founding date.
- Refreshes every 60 seconds.

## Run it

Open `index.html` in a browser, or serve it:

```
python3 -m http.server 8080
```

## Deploy on GitHub Pages

Settings → Pages → Deploy from branch → `main` → `/ (root)`.

---

Made by Roblox Tableboard Studios. Not affiliated with Roblox Corporation.

## Addon: the Dec 11 announcement

The page carries the full next-project announcement from Lead Developer & CEO Bryce_TBS posted in the Tableboard Studios Discord on Dec 11, 2026: the real 6-second teaser video (`intro_v7.mp4`, a lighthouse in fog sweeping its beam over the sea with the TABLEBOARD STUDIOS title, set to music; autoplays muted, tap for sound), "Are you ready for our next project? We sure are!", credits to Senior Developers @gt_awsomejos and @Dxrq1, the @Game Development Pings tag, and the reaction counts. The live yes/no answer key and real-time Roblox data above it are unchanged.

## Addon: growth & signals power pack (Dec 12, 2026)

- **Momentum charts**: the automatic check records one data point per day into `data/history.json`; the page draws visits and members momentum with real growth rates.
- **Signal log**: every change the checker catches (description edits, answer moves, new universes, member and visit milestones, launch-signal flips) is written to `data/events.json` and shown as a dated timeline.
- **Universe radar**: every public universe under the studio group, live from Roblox, sortable and searchable, with players, visits and last-update columns.
- **Speed**: a service worker (`sw.js`) precaches the page and serves instant repeat loads, with network-first refreshes for the data files.
- The helper bot answers "how fast is the studio growing?" from the same history.


## Addon: Roblox Studio link — the Poke Tracker Bridge (Dec 12, 2026)

Connects Roblox Studio to the tracker in both directions.

**Studio → you:** `studio/poke-tracker-bridge.lua` is a Roblox Studio plugin. It shows the live answer, check tally, stats, momentum and the last signals in a Studio dock panel, re-reading every 5 minutes and every time it opens. Install: paste the file into a new Script, right-click the Script → **Save as Plugin**, enable **Allow HTTP Requests** (Game Settings → Security), then click the **Tracker** toolbar button.

**Studio → the site:** publish a build ping in `data/studio.json`:

```json
{
  "project": "Project 2027",
  "status": "in build",
  "version": "0.4.2",
  "note": "Spirit-class hull systems test",
  "at": "2026-12-12T19:00:00Z"
}
```

The site's **Roblox Studio link** section shows the feed live (a LIVE pill once it exists, WAITING before that), and the on-page helper bot answers studio questions with the same steps. Studio itself cannot write to GitHub, so the file is committed like any other (or ask Fo).

## Addon: music player (Dec 20, 2026)

- A floating 🎵 button (bottom-left, opposite the helper bot) opens the **TBS Music Player**: add audio files from your device with the button or drag & drop, and build a playlist with prev/next/loop, seek bar and volume.
- **Speed modes**: Nightcore 1.25x (faster and higher-pitched, the classic nightcore sound), Daycore 0.8x, or Original. The speed choice and volume are remembered between visits.
- **100% local**: audio is played straight from the file picker via object URLs, nothing is uploaded anywhere (GitHub Pages is static, so a playlist lasts for the visit).
- The helper bot grew a **music intent** — ask it about the player and it opens it for you — and "Open the music player" joined the default chips.
