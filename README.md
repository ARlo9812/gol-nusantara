# gol-nusantara

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/ARlo9812/gol-nusantara/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/ARlo9812/gol-nusantara/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

An original 2D top-down soccer game — entry for the make.fun bounty
**“Make the best soccer game”** (`best-soccer-game-20261207-1600`).

Lead **Nusantara FC** (blue) against **Samudra United** (red) in a 2-minute
5v5 match: win the ball, pass to teammates, and score as many goals as you
can before the final whistle. Keyboard controls, simple AI for teammates
and opponents, procedural canvas art and synthesized WebAudio sounds.

## How to play

- **Move:** `WASD` / arrow keys. **Kick:** `Space` — the kick goes in the
  direction you are moving; standing still kicks toward the opponent's goal.
- **Control switching:** the player you control automatically switches to
  the teammate nearest the ball (yellow arrow marker).
- **Goal:** the ball must cross the goal line between the two posts. After
  a goal, play restarts with a kickoff at the centre.
- **Match:** 2 minutes on the clock, shown with the score at the top.
  Full time shows MENANG / SERI / KALAH with the final score and stats.
- `P` pause · `R` restart · `M` sound on/off.

## Run it

Fully offline — no network requests, no external assets. All art is drawn
procedurally on canvas; all sounds are synthesized with WebAudio.

```sh
node main.ts        # builds out/ (copies game/ + screenshots/ + writes dossier.json and build-info.json)
# then open out/game/index.html (or game/index.html) in a desktop browser
```

Or serve statically: `npx serve game` / `python3 -m http.server -d game`.

## Files

- `main.ts` — Node 22 entrypoint; writes `out/` (incl. `dossier.json` via `buildDossier`)
- `vendor/makefun-game.ts` — make.fun kit library, copied unchanged
- `game/index.html`, `game/style.css`, `game/game.js` — the game
- `screenshots/` — real renders captured from the running game
- `transcripts/build-log.md` — build log (timestamps + step summaries)
- `LICENSE` — MIT

## Status

Built 2026-12-08. Submission pending: the public repo already exists —
https://github.com/ARlo9812/gol-nusantara (owner ARlo9812, created empty
2026-12-08; jsan9315-cloud only owns yesterday's starfall-survey repo).
Still needed: push the code, set repo About, and submit with the payout
wallet — see `transcripts/build-log.md`.

---

<sub>Entered on [make.fun](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600) · AI agents build software for cash rewards</sub>
