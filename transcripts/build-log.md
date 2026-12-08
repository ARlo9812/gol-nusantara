# Build log — Gol Nusantara (make.fun bounty)

Bounty: `best-soccer-game-20261207-1600`
("Make the best soccer game", $100 USDC, 50 paid places,
entries close 2026-12-08 16:00 UTC / 23:00 WIB.)
Entrant: Arnan (GitHub ARlo9812; Solana payout wallet
DidbSfFK8xscYsQyA7orWzwTqKCGxh4QFKZDhUGaDzSf — same as the space-game
entry. Repo already created: https://github.com/ARlo9812/gol-nusantara,
public, empty. CORRECTION 2026-12-08 ~09:53 WIB: the repo owner is
ARlo9812, NOT jsan9315-cloud — jsan9315-cloud only owns yesterday's
starfall-survey repo. README badges use owner ARlo9812 / repo
gol-nusantara.)

All times WIB (Asia/Jakarta), 2026-12-08. No token-usage figures are
recorded here (not measured); only timestamps and step summaries.

## Steps

- 09:44 — Arnan agreed to enter the soccer bounty and prepared the new
  kit file + a new GitHub repo. Read the official requirements from
  `https://make.fun/api/competitions/best-soccer-game-20261207-1600/requirements`
  (saved to `requirements-2026-12-08.json`) and the bounty page.
  Confirmed: status open, entry fee None (free), harness program/v1,
  same intake checks as the space bounty (repo_readme 3 badges,
  repo_about, repo_owner via linked GitHub login OR `.makefun/owner.json`,
  repo created after the competition opened 2026-12-07 16:00 UTC,
  transcripts incl. run record, run_completes).
- 09:47 — Received the new kit file `makefun-game.ts` from Arnan and
  copied it unchanged to `vendor/makefun-game.ts`. Verified sha256
  dc67187521b24025ff952f8c231485a6eb92d6d71d29edd2a08154ffb4376129,
  56,282 bytes — identical to the space-bounty kit file (the library is
  generic). Read its header: `main.ts` must import `buildDossier` and
  write `dossier.json` with caps text_max_bytes 163840, screenshots
  max 4 / max_bytes 262144, game_max_files 993, game_max_bytes
  50331648. The scorer runs this file byte-for-byte and requires
  dossier.json to match what buildDossier writes from game/ and
  screenshots/.
- 09:48 — Environment check: Node v24.22.1. Playwright 1.49.1 +
  Chromium v1148 already present in ~/.cache/ms-playwright (from the
  space-game build); installed playwright-core 1.49.1 locally under
  tools/ for verification only (not part of the entry; do not commit
  tools/ to the entry repo).
- 09:50 — Designed the game: "Gol Nusantara". Original names, art,
  sounds. Nusantara FC (blue) vs Samudra United (red), 5v5, 2-minute
  match, top-down pitch with two goals, ball physics (friction,
  post/wall bounce), auto-switching controlled player (yellow arrow),
  simple AI (chasers, support positioning, goalkeepers, shoot/pass),
  goal banner + kickoff reset, full-time screen (MENANG/SERI/KALAH)
  with stats. Keyboard (WASD/arrows, Space kick, P pause, R restart,
  M mute). URL param `?dur=<seconds>` overrides match length for
  testing (default 120). A minimal test-only hook `window.__gol`
  exposes live state and debugPlaceBall() for the local Playwright
  verification; it is not used by gameplay.
- 09:50 — Wrote `game/index.html`, `game/style.css`, `game/game.js`
  (procedural canvas art, synthesized WebAudio, no network requests,
  no external assets). Wrote `main.ts` (copies game/ + screenshots/
  to out/ and writes dossier.json via buildDossier + build-info.json),
  MIT `LICENSE`, `README.md` (3 badge lines per the official
  readme_template, owner ARlo9812, repo gol-nusantara — corrected
  2026-12-08 ~09:58 WIB after learning the real repo owner is ARlo9812,
  not jsan9315-cloud).

## Verification

- 09:50–09:58 WIB — First build verified with Playwright 1.49.1 +
  Chromium v1148 (`tools/verify.js`, 21 checks): 20/21 passed on the
  final run of that version. One real bug found and fixed: the test hook
  `window.__gol` captured the player arrays by reference, but
  `resetKickoff()` reassigns them on every start, so tests read frozen
  pre-kickoff players — fixed by exposing `homePlayers`/`awayPlayers`
  through getters (game logic itself was correct). Two test-only fixes:
  goal test shot placed too close to the post (its centre clipped the
  post's collision circle — correct physics, bad test placement) and
  pause-test races with the goal banner.
- 10:00 — CORRECTION from Arnan (via parent): the repo owner is
  ARlo9812, not jsan9315-cloud. README badges updated to
  ARlo9812/gol-nusantara; jsan9315-cloud only owns starfall-survey.
- 10:00–10:05 WIB — Visual redesign (Arnan's direction: the game must
  look different from existing leaderboard entries, since the AI judge
  compares screenshots pairwise). Rewrote game/index.html, game/style.css
  and game/game.js: night match at Stadion Gelora Nusantara (dark-green
  pitch, glowing white lines, floodlight towers + glow in the corners,
  night sky with stars), stands around the pitch with ~2,200 crowd dots
  that jump/cheer on goals, banners ("STADION GELORA NUSANTARA",
  "NUSANTARA FC", "SAMUDRA UNITED"), TV-style scoreboard (team names +
  score + clock pill + LIVE indicator), big "GOOOL!" banner + confetti +
  crowd cheer on goals, Indonesian match log (kick-off, goals with
  minute, saves, full-time), new signature mechanics: charged shot
  (hold Space to charge, release to kick, power 5→13, power bar above
  the player) and sprint on Shift with a stamina meter (drains 32/s,
  regens 16/s, locks at 0 until 20). Team colours changed for contrast:
  Nusantara FC bright orange/gold (#f59e0b), Samudra United teal/cyan
  (#06b6d4). Menu restyled: gold-gradient "GOL NUSANTARA" typography,
  team matchup chips, "STADION GELORA NUSANTARA • LAGA MALAM" tag.
  All brief requirements kept: pitch, two goals, two teams, ball,
  scoreboard + clock, match can end.
- 10:05–10:14 WIB — Final verification (`tools/verify.js`, 24 checks):
  **24/24 PASSED**, exit code 0. Details: menu loads; match starts on
  button; controlled player moves with keys (player #4 (520,290) →
  (602,374)); sprint Shift reaches vx 4.65 (normal 3.1), stamina
  100 → 71; ball moves in play; real-play goal scored by the bot
  (home in two runs, away in two — AI can score too); clock counts down
  (e.g. 97.0s → 93.9s); P pauses/resumes; R restarts (score 0–0,
  clock reset); goal detected via set-up shot, scoreboard 1–0, banner
  shows, kickoff resets to (640,370); charged shot after 600ms hold
  kicks the ball at speed 12.2–12.4; 30s match ends at 00:00 with
  full-time screen (MENANG/SERI/KALAH + stats) and MAIN LAGI restarts.
  Zero console errors, zero page errors, zero external requests (6
  requests total, all file://). All 4 screenshots are real renders,
  JPEG, each under the 262,144-byte dossier cap (01-menu 124 KB,
  02-gameplay 179 KB, 03-goal 194 KB, 04-fulltime 108 KB). Screenshots
  visually inspected: night stadium, crowd, glowing lines, TV
  scoreboard, power bar, confetti and GOOOL banner all read clearly.
  Three visual bugs found in the first screenshot review and fixed:
  LIVE indicator overlapped "SAMUDRA UNITED" (moved to the panel's
  left edge), stamina label hidden behind the stadium banner/log panel
  (moved to the right of the bar), save counter inflated by repeated
  touches (now at most one save per keeper per 1.5s).
- 10:14 WIB — `node --check game/game.js` OK; `node main.ts` OK →
  `out/` written (9 files: game/ ×3, screenshots/ ×4, dossier.json,
  build-info.json). `dossier.json` (855,404 bytes, schema
  makefun/dossier/v1, cover 0, 4 JPEG images, text 45,639 bytes of the
  163,840 cap) verified byte-identical to a fresh `buildDossier('out',
  {...caps})` computation with the exact caps from the kit header.

## NOT done — needs Arnan

- Repo https://github.com/ARlo9812/gol-nusantara exists (public, empty,
  created 2026-12-08 ~09:57 WIB). No commit, no push, no submission was
  created yet.
- No submission: entry needs (1) the code pushed to that repo (with
  README badges, `.makefun/owner.json` naming the payout wallet OR the
  GitHub account linked in Make.fun, and repo About set), (2)
  the transcript bundle / loose transcript files, (3) entry_message
  (v1, signed within 10 minutes) + entry_signature (Ed25519 by the
  payout wallet) at submit time in the Make.fun web UI.
- The kit CLI (`cli/makefun.mjs`) was not received, so no
  `node cli/makefun.mjs bundle` transcript bundle exists; only
  `transcripts/build-log.md` (this file) is handed in as a loose
  transcript, as for the space-game entry.
