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
