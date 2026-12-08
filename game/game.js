/**
 * Gol Nusantara — an original 2D top-down soccer game.
 *
 * A NIGHT match at Stadion Gelora Nusantara: Nusantara FC (bright
 * orange/gold, home, attacks right) vs Samudra United (teal/cyan, away,
 * attacks left). 5v5, 2-minute match, floodlit dark-green pitch, stands
 * full of supporters, TV-style scoreboard, charged shots and sprint with
 * a stamina meter. All art is drawn procedurally on canvas; all sounds
 * are synthesized with WebAudio. Zero network requests, zero external
 * assets — fully offline.
 *
 * Controls: WASD/arrows move, hold Space to charge a shot (release to
 * kick — the longer the hold, the harder the shot; a power bar shows
 * above the player), Shift sprints (drains stamina), P pause, R restart,
 * M mute. The controlled player auto-switches to the teammate nearest
 * the ball (yellow... white arrow marker).
 *
 * Test hooks (used only by the local Playwright verification, never by
 * gameplay): window.__gol exposes the live state and debugPlaceBall().
 * URL params: ?dur=<seconds> overrides the match length (default 120);
 * ?autoswitch=0 keeps the controlled player fixed for deterministic
 * testing (default is auto-switching, as shipped).
 */
'use strict';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const W = 1280;
const H = 720;
const PITCH = { x: 150, y: 130, w: 980, h: 480 }; // right=1130, bottom=610, centre (640,370)
const GOAL = { y0: 315, y1: 425, depth: 26 };
const POSTS = [
  { x: PITCH.x, y: GOAL.y0 }, { x: PITCH.x, y: GOAL.y1 },
  { x: PITCH.x + PITCH.w, y: GOAL.y0 }, { x: PITCH.x + PITCH.w, y: GOAL.y1 },
];
const PLAYER_R = 14;
const BALL_R = 9;
const FRICTION = 0.988;
const MAX_BALL_SPEED = 14;

const params = new URLSearchParams(location.search);
const MATCH_SECONDS = Math.max(10, parseInt(params.get('dur') || '120', 10) || 120);
// Test-only option (like ?dur=): ?autoswitch=0 keeps the controlled player
// fixed, so local verification can steer one player deterministically.
// Default (no param) is auto-switching, as shipped.
const AUTO_SWITCH = params.get('autoswitch') !== '0';

// ---------------------------------------------------------------- state
const state = {
  mode: 'menu', // 'menu' | 'play' | 'goal' | 'pause' | 'over'
  timeLeft: MATCH_SECONDS,
  score: { home: 0, away: 0 },
  stats: { shotsHome: 0, shotsAway: 0, savesHome: 0, savesAway: 0 },
  lastSaveAt: { home: 0, away: 0 }, // ms, per GK — a save counts at most once per 1.5s
  goalBanner: 0,
  goalText: '',
  goalScorer: '',
  kickCooldown: 0,
  switchCooldown: 0,
  controlled: 3, // index into home players (0 = GK, never controlled)
  frame: 0,
  muted: false,
  charging: 0, // 0 = not charging, else 0..1 shot power
  _prevSpace: false,
  stamina: 100,
  sprintLocked: false,
  cheer: 0, // crowd excitement 0..1, decays
  confetti: [], // {x,y,vx,vy,rot,vr,w,h,color}
};

const HOME = { name: 'NUSANTARA FC', short: 'NUS', color: '#f59e0b', dark: '#92400e', light: '#fde68a', num: '#451a03' };
const AWAY = { name: 'SAMUDRA UNITED', short: 'SAM', color: '#06b6d4', dark: '#155e75', light: '#a5f3fc', num: '#082f49' };

function makePlayers(team, isHome) {
  const dir = isHome ? 1 : -1; // attack direction
  const gx = isHome ? 182 : 1098; // goalkeeper x
  const base = [
    { num: 1, role: 'GK', hx: gx, hy: 370 },
    { num: 2, role: 'DF', hx: isHome ? 330 : 950, hy: 230 },
    { num: 3, role: 'DF', hx: isHome ? 330 : 950, hy: 510 },
    { num: 4, role: 'FW', hx: isHome ? 520 : 760, hy: 290 },
    { num: 5, role: 'FW', hx: isHome ? 520 : 760, hy: 450 },
  ];
  return base.map((b) => ({
    team, num: b.num, role: b.role,
    x: b.hx, y: b.hy, hx: b.hx, hy: b.hy,
    vx: 0, vy: 0, dir, kickCd: 0,
  }));
}

let homePlayers = makePlayers(HOME, true);
let awayPlayers = makePlayers(AWAY, false);
const ball = { x: 640, y: 370, vx: 0, vy: 0 };

function allPlayers() { return homePlayers.concat(awayPlayers); }

function resetKickoff() {
  homePlayers = makePlayers(HOME, true);
  awayPlayers = makePlayers(AWAY, false);
  ball.x = 640; ball.y = 370; ball.vx = 0; ball.vy = 0;
  state.controlled = 3;
  state.kickCooldown = 0;
  state.charging = 0;
}

function resetMatch() {
  state.score = { home: 0, away: 0 };
  state.stats = { shotsHome: 0, shotsAway: 0, savesHome: 0, savesAway: 0 };
  state.lastSaveAt = { home: 0, away: 0 };
  state.timeLeft = MATCH_SECONDS;
  state.goalBanner = 0;
  state.stamina = 100;
  state.sprintLocked = false;
  state.cheer = 0;
  state.confetti = [];
  resetKickoff();
}

// ---------------------------------------------------------------- audio
let audioCtx = null;
function audio() {
  if (!audioCtx) {
    try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { audioCtx = null; }
  }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}
function tone(freq, dur, type, vol, when) {
  if (state.muted) return;
  const ac = audio(); if (!ac) return;
  const t0 = ac.currentTime + (when || 0);
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type || 'sine';
  o.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(vol || 0.15, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g).connect(ac.destination);
  o.start(t0); o.stop(t0 + dur + 0.02);
}
function noiseBurst(dur, vol, freq) {
  if (state.muted) return;
  const ac = audio(); if (!ac) return;
  const t0 = ac.currentTime;
  const len = Math.floor(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource();
  src.buffer = buf;
  const f = ac.createBiquadFilter();
  f.type = 'bandpass'; f.frequency.value = freq || 800; f.Q.value = 0.8;
  const g = ac.createGain();
  g.gain.setValueAtTime(vol || 0.2, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  src.connect(f).connect(g).connect(ac.destination);
  src.start(t0);
}
const sfx = {
  kick() { noiseBurst(0.08, 0.35, 300); tone(110, 0.1, 'sine', 0.3); },
  bounce() { tone(180, 0.05, 'sine', 0.08); },
  whistle(times) {
    for (let i = 0; i < (times || 1); i++) {
      tone(2300, 0.28, 'square', 0.06, i * 0.35);
      tone(2350, 0.28, 'square', 0.05, i * 0.35);
    }
  },
  goal() {
    noiseBurst(1.2, 0.25, 1200);
    tone(523, 0.18, 'triangle', 0.18, 0);
    tone(659, 0.18, 'triangle', 0.18, 0.15);
    tone(784, 0.35, 'triangle', 0.2, 0.3);
  },
  click() { tone(660, 0.06, 'sine', 0.12); },
};

// ---------------------------------------------------------------- input
const keys = {};
addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
  if (e.repeat) return;
  keys[e.key.toLowerCase()] = true;
  if (e.key === ' ' || e.key === 'Spacebar') keys[' '] = true;
  if (e.key.toLowerCase() === 'p') togglePause();
  if (e.key.toLowerCase() === 'r') restartFromKey();
  if (e.key.toLowerCase() === 'm') { state.muted = !state.muted; updateMuteLabel(); }
});
addEventListener('keyup', (e) => {
  keys[e.key.toLowerCase()] = false;
  if (e.key === ' ' || e.key === 'Spacebar') keys[' '] = false;
});

function inputDir() {
  let x = 0, y = 0;
  if (keys['a'] || keys['arrowleft']) x -= 1;
  if (keys['d'] || keys['arrowright']) x += 1;
  if (keys['w'] || keys['arrowup']) y -= 1;
  if (keys['s'] || keys['arrowdown']) y += 1;
  if (x !== 0 && y !== 0) { x *= Math.SQRT1_2; y *= Math.SQRT1_2; }
  return { x, y };
}

// ---------------------------------------------------------------- helpers
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function dist(ax, ay, bx, by) { return Math.hypot(ax - bx, ay - by); }
function nearestToBall(players) {
  let best = players[0], bd = Infinity;
  for (const p of players) {
    const d = dist(p.x, p.y, ball.x, ball.y);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}
function moveToward(p, tx, ty, speed) {
  const dx = tx - p.x, dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 2) { p.vx *= 0.8; p.vy *= 0.8; return; }
  p.vx = (dx / d) * speed;
  p.vy = (dy / d) * speed;
}
function applyPlayerMotion(p) {
  p.x = clamp(p.x + p.vx, PITCH.x + PLAYER_R, PITCH.x + PITCH.w - PLAYER_R);
  p.y = clamp(p.y + p.vy, PITCH.y + PLAYER_R, PITCH.y + PITCH.h - PLAYER_R);
}
function separatePlayers() {
  const ps = allPlayers();
  for (let i = 0; i < ps.length; i++) {
    for (let j = i + 1; j < ps.length; j++) {
      const a = ps[i], b = ps[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = PLAYER_R * 2;
      if (d > 0 && d < min) {
        const push = (min - d) / 2;
        const nx = dx / d, ny = dy / d;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
      }
    }
  }
}

// Ball-player contact: dribble push. Returns true if touched.
function touchBall(p) {
  const dx = ball.x - p.x, dy = ball.y - p.y;
  const d = Math.hypot(dx, dy);
  const min = PLAYER_R + BALL_R;
  if (d >= min || d === 0) return false;
  const nx = dx / d, ny = dy / d;
  // push the ball out of the player and along the player's motion
  ball.x = p.x + nx * min;
  ball.y = p.y + ny * min;
  ball.vx += p.vx * 0.55 + nx * 0.6;
  ball.vy += p.vy * 0.55 + ny * 0.6;
  const sp = Math.hypot(ball.vx, ball.vy);
  if (sp > MAX_BALL_SPEED) { ball.vx *= MAX_BALL_SPEED / sp; ball.vy *= MAX_BALL_SPEED / sp; }
  return true;
}

function kickBall(p, tx, ty, power) {
  const dx = tx - p.x, dy = ty - p.y;
  const d = Math.hypot(dx, dy) || 1;
  ball.vx = (dx / d) * power;
  ball.vy = (dy / d) * power;
  p.kickCd = 40;
  sfx.kick();
  if (p.team === HOME) state.stats.shotsHome++; else state.stats.shotsAway++;
}

function goalCenterX(team) {
  return team === HOME ? PITCH.x + PITCH.w : PITCH.x;
}

function minuteStr() {
  const el = Math.max(0, MATCH_SECONDS - state.timeLeft);
  return `${String(Math.floor(el / 60)).padStart(2, '0')}:${String(Math.floor(el % 60)).padStart(2, '0')}`;
}

// ---------------------------------------------------------------- match log (DOM, Indonesian)
const logLinesEl = document.getElementById('log-lines');
const lastLogAt = {};
function addLog(text, kind) {
  if (!logLinesEl) return;
  const now = performance.now();
  if (kind) {
    if (lastLogAt[kind] && now - lastLogAt[kind] < 4000) return;
    lastLogAt[kind] = now;
  }
  const div = document.createElement('div');
  div.className = 'log-line';
  div.textContent = text;
  logLinesEl.prepend(div);
  while (logLinesEl.children.length > 3) logLinesEl.removeChild(logLinesEl.lastChild);
}

// ---------------------------------------------------------------- confetti + crowd cheer
const CONFETTI_COLORS = ['#f59e0b', '#facc15', '#ffffff', '#06b6d4', '#f472b6', '#34d399'];
function spawnConfetti(n) {
  for (let i = 0; i < n; i++) {
    state.confetti.push({
      x: Math.random() * W,
      y: -20 - Math.random() * 120,
      vx: (Math.random() - 0.5) * 1.6,
      vy: 2 + Math.random() * 3,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.2,
      w: 5 + Math.random() * 5,
      h: 7 + Math.random() * 6,
      color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
    });
  }
}
function updateConfetti() {
  if (state.confetti.length === 0) return;
  for (const c of state.confetti) {
    c.x += c.vx + Math.sin((state.frame + c.y) * 0.05) * 0.8;
    c.y += c.vy;
    c.rot += c.vr;
  }
  state.confetti = state.confetti.filter((c) => c.y < H + 30);
}

// ---------------------------------------------------------------- AI
function aiMove(p, isControlled) {
  if (isControlled) return;
  const team = p.team;
  const mates = team === HOME ? homePlayers : awayPlayers;
  const chaser = nearestToBall(mates.filter((m) => m.role !== 'GK'));

  if (p.role === 'GK') {
    // Guard the goal line, track the ball, dive when it gets close.
    const gx = team === HOME ? PITCH.x + 32 : PITCH.x + PITCH.w - 32;
    const gy = clamp(ball.y, GOAL.y0 + 10, GOAL.y1 - 10);
    const near = dist(p.x, p.y, ball.x, ball.y) < 190;
    if (near) moveToward(p, ball.x + ball.vx * 8, ball.y + ball.vy * 8, 4.1);
    else moveToward(p, gx, gy, 2.6);
    return;
  }

  if (p === chaser) {
    // Chase the ball with a little prediction.
    moveToward(p, ball.x + ball.vx * 10, ball.y + ball.vy * 10, 2.55);
    // Shoot when in range, pass when a mate is clearly ahead.
    if (p.kickCd <= 0 && dist(p.x, p.y, ball.x, ball.y) < PLAYER_R + BALL_R + 6) {
      const goalX = goalCenterX(team);
      const goalY = 370 + (p.y < 370 ? 34 : -34); // aim inside the far corner, clear of the post
      const dGoal = dist(p.x, p.y, goalX, 370);
      if (dGoal < 340) {
        kickBall(p, goalX, goalY, 10.5);
      } else {
        // pass forward to the mate furthest upfield, if one is open
        const matesAhead = mates.filter((m) => m !== p && m.role !== 'GK' &&
          (team === HOME ? m.x > p.x + 60 : m.x < p.x - 60));
        if (matesAhead.length > 0) {
          const mate = matesAhead.reduce((a, b) => (team === HOME ? (b.x > a.x ? b : a) : (b.x < a.x ? b : a)));
          kickBall(p, mate.x, mate.y, 6.5);
        }
      }
    }
    return;
  }

  // Support: hold a shifted home position.
  const shift = clamp((ball.x - 640) * 0.28, -160, 160);
  const tx = clamp(p.hx + shift, PITCH.x + 40, PITCH.x + PITCH.w - 40);
  const ty = clamp(p.hy + (ball.y - 370) * 0.22, PITCH.y + 40, PITCH.y + PITCH.h - 40);
  moveToward(p, tx, ty, 2.2);
}

// ---------------------------------------------------------------- update
function updateBall() {
  ball.x += ball.vx;
  ball.y += ball.vy;
  ball.vx *= FRICTION;
  ball.vy *= FRICTION;

  // Top / bottom walls.
  if (ball.y < PITCH.y + BALL_R) { ball.y = PITCH.y + BALL_R; ball.vy = Math.abs(ball.vy) * 0.7; sfx.bounce(); }
  if (ball.y > PITCH.y + PITCH.h - BALL_R) { ball.y = PITCH.y + PITCH.h - BALL_R; ball.vy = -Math.abs(ball.vy) * 0.7; sfx.bounce(); }

  // Goal posts (circle bounce).
  for (const post of POSTS) {
    const dx = ball.x - post.x, dy = ball.y - post.y;
    const d = Math.hypot(dx, dy);
    const min = BALL_R + 5;
    if (d > 0 && d < min) {
      const nx = dx / d, ny = dy / d;
      const dot = ball.vx * nx + ball.vy * ny;
      if (dot < 0) {
        ball.vx -= 2 * dot * nx;
        ball.vy -= 2 * dot * ny;
        ball.vx *= 0.8; ball.vy *= 0.8;
        sfx.bounce();
      }
      ball.x = post.x + nx * min;
      ball.y = post.y + ny * min;
    }
  }

  // Goal line: the ball's centre crossing the line inside the mouth is a
  // goal; outside the mouth it bounces off the wall behind the line.
  const inMouth = ball.y > GOAL.y0 && ball.y < GOAL.y1;
  if (ball.x <= PITCH.x) {
    if (inMouth) return goalScored(AWAY);
    ball.x = PITCH.x + BALL_R; ball.vx = Math.abs(ball.vx) * 0.7; sfx.bounce();
  } else if (ball.x < PITCH.x + BALL_R && !inMouth) {
    ball.x = PITCH.x + BALL_R; ball.vx = Math.abs(ball.vx) * 0.7; sfx.bounce();
  }
  if (ball.x >= PITCH.x + PITCH.w) {
    if (inMouth) return goalScored(HOME);
    ball.x = PITCH.x + PITCH.w - BALL_R; ball.vx = -Math.abs(ball.vx) * 0.7; sfx.bounce();
  } else if (ball.x > PITCH.x + PITCH.w - BALL_R && !inMouth) {
    ball.x = PITCH.x + PITCH.w - BALL_R; ball.vx = -Math.abs(ball.vx) * 0.7; sfx.bounce();
  }
}

function goalScored(team) {
  state.score[team === HOME ? 'home' : 'away']++;
  state.goalScorer = team.name;
  state.goalText = team === HOME ? 'GOOOL! NUSANTARA FC' : 'GOL! SAMUDRA UNITED';
  state.goalBanner = 150;
  state.mode = 'goal';
  state.cheer = 1;
  state.charging = 0;
  spawnConfetti(160);
  sfx.goal();
  sfx.whistle(1);
  const s = state.score;
  if (team === HOME) addLog(`GOOOL! Nusantara FC mencetak gol! (menit ${minuteStr()}) — Skor NUS ${s.home}–${s.away} SAM.`);
  else addLog(`Gol! Samudra United mencetak gol! (menit ${minuteStr()}) — Skor NUS ${s.home}–${s.away} SAM.`);
}

function update(dt) {
  state.frame++;
  updateConfetti();
  if (state.cheer > 0) state.cheer = Math.max(0, state.cheer - dt * 0.35);
  if (state.mode === 'goal') {
    state.goalBanner--;
    if (state.goalBanner <= 0) {
      resetKickoff();
      state.mode = 'play';
    }
    return;
  }
  if (state.mode !== 'play') return;

  // Match clock.
  state.timeLeft -= dt;
  if (state.timeLeft <= 0) {
    state.timeLeft = 0;
    endMatch();
    return;
  }

  // Controlled player.
  const me = homePlayers[state.controlled];
  const dir = inputDir();
  const nearBall = dist(me.x, me.y, ball.x, ball.y) < PLAYER_R + BALL_R + 12;

  // Charged shot: hold Space to charge, release to kick. Power 5..13.
  const spaceNow = !!keys[' '];
  if (spaceNow && !state._prevSpace && state.charging === 0 &&
      state.kickCooldown <= 0 && me.kickCd <= 0 && nearBall) {
    state.charging = 0.01;
  }
  if (!spaceNow && state._prevSpace && state.charging > 0) {
    const power = 5 + state.charging * 8;
    let tx, ty;
    if (dir.x !== 0 || dir.y !== 0) { tx = me.x + dir.x * 100; ty = me.y + dir.y * 100; }
    else { tx = goalCenterX(HOME); ty = 370 + (me.y < 370 ? 36 : -36); }
    kickBall(me, tx, ty, power);
    state.kickCooldown = 25;
    state.charging = 0;
  }
  state._prevSpace = spaceNow;
  if (state.charging > 0) {
    state.charging = Math.min(1, state.charging + dt / 0.7);
    if (!nearBall) state.charging = 0; // lost the ball: cancel the charge
  }

  // Sprint (Shift) with stamina; charging slows the player down.
  let speed = 3.1;
  const sprinting = keys['shift'] && !state.sprintLocked && state.stamina > 0 &&
    (dir.x !== 0 || dir.y !== 0) && state.charging === 0;
  if (sprinting) {
    speed = 4.65;
    state.stamina = Math.max(0, state.stamina - 32 * dt);
    if (state.stamina <= 0) state.sprintLocked = true;
  } else {
    state.stamina = Math.min(100, state.stamina + 16 * dt);
    if (state.sprintLocked && state.stamina > 20) state.sprintLocked = false;
  }
  if (state.charging > 0) speed *= 0.55;
  me.vx = dir.x * speed;
  me.vy = dir.y * speed;

  if (state.kickCooldown > 0) state.kickCooldown--;

  // Auto-switch control to the home outfielder nearest the ball.
  if (AUTO_SWITCH && state.switchCooldown > 0) state.switchCooldown--;
  else if (AUTO_SWITCH) {
    const nearest = nearestToBall(homePlayers.filter((p) => p.role !== 'GK'));
    if (nearest !== me && dist(nearest.x, nearest.y, ball.x, ball.y) <
        dist(me.x, me.y, ball.x, ball.y) - 60) {
      state.controlled = homePlayers.indexOf(nearest);
      state.switchCooldown = 30;
    }
  }

  // AI for everyone else.
  for (const p of homePlayers) { if (p !== me) aiMove(p, false); }
  for (const p of awayPlayers) aiMove(p, false);

  // Cooldowns.
  for (const p of allPlayers()) if (p.kickCd > 0) p.kickCd--;

  // Motion + contacts.
  for (const p of allPlayers()) applyPlayerMotion(p);
  separatePlayers();
  for (const p of allPlayers()) {
    if (touchBall(p)) {
      // A goalkeeper touch on a shot counts as a save (at most one per 1.5s
      // per keeper — a ball rolling along the keeper is one save, not many).
      if (p.role === 'GK' && Math.hypot(ball.vx, ball.vy) > 5) {
        const key = p.team === HOME ? 'home' : 'away';
        const now = performance.now();
        if (now - state.lastSaveAt[key] > 1500) {
          state.lastSaveAt[key] = now;
          if (key === 'home') { state.stats.savesHome++; addLog('Penyelamatan gemilang kiper Nusantara FC!', 'save-home'); }
          else { state.stats.savesAway++; addLog('Penyelamatan gemilang kiper Samudra United!', 'save-away'); }
        }
      }
    }
  }
  updateBall();
}

function endMatch() {
  state.mode = 'over';
  sfx.whistle(3);
  const { home, away } = state.score;
  const title = home > away ? 'MENANG!' : home < away ? 'KALAH' : 'SERI';
  if (home > away) { state.cheer = 1; spawnConfetti(220); }
  document.getElementById('end-title').textContent = title;
  document.getElementById('end-title').className = home > away ? 'win' : home < away ? 'lose' : 'draw';
  document.getElementById('end-text').textContent =
    `Skor akhir ${HOME.name} ${home} — ${away} ${AWAY.name}. ` +
    (home > away ? 'Nusantara FC juara di kandang sendiri, di hadapan Gelora Nusantara yang bergemuruh!'
      : home < away ? 'Samudra United menang kali ini. Balas dendam di pertandingan berikutnya!'
        : 'Kedua tim sama kuat — tidak ada pemenang malam ini.');
  const s = state.stats;
  document.getElementById('end-stats').innerHTML =
    `<div class="stat"><span>SKOR AKHIR</span><b>${home} — ${away}</b></div>` +
    `<div class="stat"><span>TEMBAKAN NUSANTARA</span><b>${s.shotsHome}</b></div>` +
    `<div class="stat"><span>TEMBAKAN SAMUDRA</span><b>${s.shotsAway}</b></div>` +
    `<div class="stat"><span>PENYELAMATAN</span><b>${s.savesHome + s.savesAway}</b></div>`;
  addLog(`Peluit akhir! Skor akhir NUS ${home}–${away} SAM — ${home > away ? 'Nusantara FC menang!' : home < away ? 'Samudra United menang.' : 'hasil seri.'}`);
  show('end');
}

// ---------------------------------------------------------------- stadium dressing
const SHIRT_COLORS = ['#f87171', '#fbbf24', '#34d399', '#60a5fa', '#f472b6', '#a78bfa', '#facc15', '#e5e7eb', '#fb923c', '#2dd4bf'];
const crowd = [];
function buildCrowd() {
  // Bands: top (under scoreboard), bottom (main stand), left, right.
  const bands = [
    { x0: 4, y0: 84, x1: 1276, y1: 126 },
    { x0: 4, y0: 614, x1: 1276, y1: 716 },
    { x0: 4, y0: 130, x1: 146, y1: 610 },
    { x0: 1134, y0: 130, x1: 1276, y1: 610 },
  ];
  for (const b of bands) {
    for (let y = b.y0 + 7; y < b.y1 - 3; y += 13) {
      for (let x = b.x0 + 6; x < b.x1 - 3; x += 11) {
        crowd.push({
          x: x + (Math.random() - 0.5) * 5,
          y: y + (Math.random() - 0.5) * 4,
          r: 2.6 + Math.random() * 1.1,
          color: SHIRT_COLORS[Math.floor(Math.random() * SHIRT_COLORS.length)],
          phase: Math.random() * Math.PI * 2,
        });
      }
    }
  }
}
const stars = [];
for (let i = 0; i < 90; i++) {
  stars.push({ x: Math.random() * W, y: Math.random() * H, r: 0.6 + Math.random() * 1.1, tw: Math.random() * Math.PI * 2 });
}
buildCrowd();

const FLOODS = [
  { x: 52, y: 52 }, { x: 1228, y: 52 },
  { x: 52, y: 700 }, { x: 1228, y: 700 },
];

function drawSky() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#020617');
  g.addColorStop(0.55, '#0a1a33');
  g.addColorStop(1, '#061120');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fff';
  for (const s of stars) {
    ctx.globalAlpha = 0.35 + 0.35 * Math.abs(Math.sin(state.frame * 0.01 + s.tw));
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawStands() {
  const bands = [
    { x: 4, y: 84, w: 1272, h: 42 },
    { x: 4, y: 614, w: 1272, h: 102 },
    { x: 4, y: 130, w: 142, h: 480 },
    { x: 1134, y: 130, w: 142, h: 480 },
  ];
  for (const b of bands) {
    ctx.fillStyle = 'rgba(11,22,40,0.94)';
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (let y = b.y + 13; y < b.y + b.h; y += 13) {
      ctx.beginPath();
      ctx.moveTo(b.x, y);
      ctx.lineTo(b.x + b.w, y);
      ctx.stroke();
    }
  }
  // Crowd dots (bounce when the crowd cheers).
  for (const c of crowd) {
    const bounce = state.cheer > 0 ? -Math.abs(Math.sin(state.frame * 0.22 + c.phase)) * state.cheer * 7 : 0;
    ctx.fillStyle = c.color;
    ctx.beginPath();
    ctx.arc(c.x, c.y + bounce, c.r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Banners.
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillStyle = '#facc15';
  ctx.fillText('★  GOL NUSANTARA  ★', 640, 105);
  // Bottom stand banner.
  ctx.fillStyle = '#facc15';
  ctx.fillRect(380, 660, 520, 34);
  ctx.fillStyle = '#451a03';
  ctx.font = 'bold 19px system-ui, sans-serif';
  ctx.fillText('STADION GELORA NUSANTARA', 640, 678);
  // Side banners, vertical.
  ctx.save();
  ctx.translate(75, 370);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = HOME.light;
  ctx.font = 'bold 19px system-ui, sans-serif';
  ctx.fillText('NUSANTARA FC', 0, 0);
  ctx.restore();
  ctx.save();
  ctx.translate(1205, 370);
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = AWAY.light;
  ctx.font = 'bold 19px system-ui, sans-serif';
  ctx.fillText('SAMUDRA UNITED', 0, 0);
  ctx.restore();
}

function drawFloodlights() {
  for (const f of FLOODS) {
    // Glow.
    const g = ctx.createRadialGradient(f.x, f.y, 6, f.x, f.y, 190);
    g.addColorStop(0, 'rgba(255,246,200,0.34)');
    g.addColorStop(1, 'rgba(255,246,200,0)');
    ctx.fillStyle = g;
    ctx.fillRect(f.x - 190, f.y - 190, 380, 380);
    // Pole.
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(f.x - 3, f.y + 8, 6, 26);
    // Head with lamps.
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(f.x - 20, f.y - 10, 40, 18);
    ctx.fillStyle = '#fff7cc';
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 2; j++) {
        ctx.beginPath();
        ctx.arc(f.x - 12 + i * 12, f.y - 5 + j * 9, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

// ---------------------------------------------------------------- render
function glowLine(fn) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 7;
  fn();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.5;
  fn();
  ctx.restore();
}

function drawPitch() {
  // Dark-green night stripes.
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#166534' : '#14532d';
    ctx.fillRect(PITCH.x + (i * PITCH.w) / 10, PITCH.y, PITCH.w / 10, PITCH.h);
  }
  ctx.strokeStyle = '#0b1f14';
  ctx.lineWidth = 4;
  ctx.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
  glowLine(() => {
    ctx.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
    ctx.beginPath();
    ctx.moveTo(PITCH.x + PITCH.w / 2, PITCH.y);
    ctx.lineTo(PITCH.x + PITCH.w / 2, PITCH.y + PITCH.h);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(PITCH.x + PITCH.w / 2, PITCH.y + PITCH.h / 2, 65, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeRect(PITCH.x, PITCH.y + 130, 130, 220);
    ctx.strokeRect(PITCH.x + PITCH.w - 130, PITCH.y + 130, 130, 220);
    ctx.strokeRect(PITCH.x, PITCH.y + 195, 55, 90);
    ctx.strokeRect(PITCH.x + PITCH.w - 55, PITCH.y + 195, 55, 90);
  });
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(PITCH.x + PITCH.w / 2, PITCH.y + PITCH.h / 2, 4, 0, Math.PI * 2);
  ctx.fill();
  // Penalty spots.
  ctx.beginPath();
  ctx.arc(PITCH.x + 88, PITCH.y + PITCH.h / 2, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(PITCH.x + PITCH.w - 88, PITCH.y + PITCH.h / 2, 3.5, 0, Math.PI * 2);
  ctx.fill();
  // Corner arcs.
  glowLine(() => {
    for (const [cx, cy, a0] of [
      [PITCH.x, PITCH.y, 0], [PITCH.x + PITCH.w, PITCH.y, Math.PI / 2],
      [PITCH.x + PITCH.w, PITCH.y + PITCH.h, Math.PI], [PITCH.x, PITCH.y + PITCH.h, -Math.PI / 2],
    ]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 16, a0, a0 + Math.PI / 2);
      ctx.stroke();
    }
  });
  // Goals (frame + net).
  for (const side of [-1, 1]) {
    const gx = side < 0 ? PITCH.x - GOAL.depth : PITCH.x + PITCH.w;
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(Math.min(gx, PITCH.x + (side < 0 ? 0 : PITCH.w)), GOAL.y0, GOAL.depth, GOAL.y1 - GOAL.y0);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 4;
    ctx.strokeRect(Math.min(gx, PITCH.x + (side < 0 ? 0 : PITCH.w)), GOAL.y0, GOAL.depth, GOAL.y1 - GOAL.y0);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    for (let i = 1; i < 4; i++) {
      const ny = GOAL.y0 + ((GOAL.y1 - GOAL.y0) * i) / 4;
      ctx.beginPath();
      ctx.moveTo(Math.min(gx, PITCH.x + (side < 0 ? 0 : PITCH.w)), ny);
      ctx.lineTo(Math.max(gx + GOAL.depth, PITCH.x + (side < 0 ? 0 : PITCH.w)), ny);
      ctx.stroke();
    }
  }
  // Posts.
  ctx.fillStyle = '#fff';
  for (const post of POSTS) {
    ctx.beginPath();
    ctx.arc(post.x, post.y, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Floodlight spill on the pitch corners.
  for (const [cx, cy] of [
    [PITCH.x, PITCH.y], [PITCH.x + PITCH.w, PITCH.y],
    [PITCH.x, PITCH.y + PITCH.h], [PITCH.x + PITCH.w, PITCH.y + PITCH.h],
  ]) {
    const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, 260);
    g.addColorStop(0, 'rgba(255,250,220,0.07)');
    g.addColorStop(1, 'rgba(255,250,220,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - 260, cy - 260, 520, 520);
  }
}

function drawScoreboard() {
  // TV-style panel, centred at the top.
  const px = 290, py = 8, pw = 700, ph = 62;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(px, py, pw, ph, 12);
  ctx.fillStyle = 'rgba(6,12,24,0.93)';
  ctx.fill();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textBaseline = 'middle';
  // Team names + score.
  ctx.font = 'bold 21px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = HOME.light;
  ctx.fillText(HOME.name, 555, 27);
  ctx.textAlign = 'left';
  ctx.fillStyle = AWAY.light;
  ctx.fillText(AWAY.name, 725, 27);
  ctx.textAlign = 'center';
  ctx.font = 'bold 36px system-ui, sans-serif';
  ctx.fillStyle = '#fff';
  ctx.fillText(`${state.score.home}  –  ${state.score.away}`, 640, 28);
  // Clock pill.
  const mm = Math.floor(state.timeLeft / 60);
  const ss = Math.floor(state.timeLeft % 60);
  const clock = `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  ctx.beginPath();
  ctx.roundRect(592, 44, 96, 22, 11);
  ctx.fillStyle = state.timeLeft <= 10 && state.mode === 'play' ? '#ef4444' : '#facc15';
  ctx.fill();
  ctx.fillStyle = state.timeLeft <= 10 && state.mode === 'play' ? '#fff' : '#111827';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText('⏱ ' + clock, 640, 55);
  // LIVE indicator (left edge — the away name is too wide on the right).
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(314, 27, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fca5a5';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('LIVE', 324, 27);
  ctx.restore();
}

function drawPlayer(p, isControlled) {
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + PLAYER_R - 2, PLAYER_R, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Body.
  ctx.beginPath();
  ctx.arc(p.x, p.y, PLAYER_R, 0, Math.PI * 2);
  ctx.fillStyle = p.team.color;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = p.team.dark;
  ctx.stroke();
  // Number.
  ctx.fillStyle = p.team.num;
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.num), p.x, p.y + 0.5);
  // Controlled marker: white ring + arrow.
  if (isControlled) {
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER_R + 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - PLAYER_R - 16);
    ctx.lineTo(p.x - 7, p.y - PLAYER_R - 6);
    ctx.lineTo(p.x + 7, p.y - PLAYER_R - 6);
    ctx.closePath();
    ctx.fill();
    // Shot-power bar while charging.
    if (state.charging > 0) {
      const bw = 44, bh = 7;
      const bx = p.x - bw / 2, by = p.y - PLAYER_R - 30;
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
      const ch = state.charging;
      ctx.fillStyle = ch < 0.5 ? '#4ade80' : ch < 0.8 ? '#facc15' : '#ef4444';
      ctx.fillRect(bx, by, bw * ch, bh);
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx - 1, by - 1, bw + 2, bh + 2);
    }
  }
}

function drawBall() {
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(ball.x, ball.y + BALL_R - 1, BALL_R, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, BALL_R, 0, Math.PI * 2);
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#334155';
  ctx.stroke();
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, 3.2, 0, Math.PI * 2);
  ctx.fill();
}

function drawConfetti() {
  for (const c of state.confetti) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.fillStyle = c.color;
    ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
    ctx.restore();
  }
}

function drawGoalBanner() {
  if (state.goalBanner <= 0) return;
  const alpha = clamp(state.goalBanner / 40, 0, 1);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(0, 270, W, 150);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#facc15';
  ctx.font = 'bold 76px system-ui, sans-serif';
  ctx.shadowColor = 'rgba(0,0,0,0.8)';
  ctx.shadowBlur = 18;
  ctx.fillText(state.goalText, 640, 318);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.fillText(`${HOME.short} ${state.score.home} — ${state.score.away} ${AWAY.short}   •   Stadion Gelora Nusantara`, 640, 382);
  ctx.restore();
}

function drawStamina() {
  // Broadcast-style stamina pill, bottom centre over the main stand,
  // below the stadium banner (no overlap).
  const bx = 520, by = 696, bw = 240, bh = 14;
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText('SPRINT (Shift)', bx + bw + 10, by + bh / 2);
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 8);
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  const frac = state.stamina / 100;
  ctx.beginPath();
  ctx.roundRect(bx + 2, by + 2, Math.max(0, (bw - 4) * frac), bh - 4, 6);
  ctx.fillStyle = state.sprintLocked ? '#ef4444' : frac > 0.3 ? '#4ade80' : '#fbbf24';
  ctx.fill();
  ctx.restore();
}

function drawVignette() {
  const g = ctx.createRadialGradient(640, 370, 300, 640, 370, 760);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

function render() {
  ctx.clearRect(0, 0, W, H);
  drawSky();
  drawStands();
  drawFloodlights();
  drawPitch();
  const me = homePlayers[state.controlled];
  for (const p of awayPlayers) drawPlayer(p, false);
  for (const p of homePlayers) { if (p !== me) drawPlayer(p, false); }
  drawBall();
  if (state.mode !== 'menu') drawPlayer(me, true);
  else drawPlayer(me, false);
  drawConfetti();
  drawVignette();
  drawGoalBanner();
  drawScoreboard();
  drawStamina();
}

// ---------------------------------------------------------------- overlays
const overlays = ['menu', 'end', 'pause'];
function show(id) {
  for (const o of overlays) document.getElementById(o).classList.toggle('hidden', o !== id);
}
function hideAll() {
  for (const o of overlays) document.getElementById(o).classList.add('hidden');
}
function updateMuteLabel() {
  document.getElementById('mute-label').textContent = state.muted ? 'Suara: MATI (M)' : 'Suara: HIDUP (M)';
}
function startMatch() {
  audio();
  sfx.click();
  sfx.whistle(1);
  resetMatch();
  state.mode = 'play';
  hideAll();
  addLog('Kick-off! Nusantara FC memulai pertandingan di Stadion Gelora Nusantara.');
}
function togglePause() {
  if (state.mode === 'play') { state.mode = 'pause'; show('pause'); }
  else if (state.mode === 'pause') { state.mode = 'play'; hideAll(); }
}
function restartFromKey() {
  if (state.mode === 'menu') return;
  resetMatch();
  state.mode = 'play';
  hideAll();
  addLog('Pertandingan diulang dari awal.');
}

document.getElementById('btn-start').addEventListener('click', startMatch);
document.getElementById('btn-again').addEventListener('click', () => { sfx.click(); startMatch(); });
document.getElementById('btn-resume').addEventListener('click', () => { sfx.click(); togglePause(); });
document.getElementById('btn-how').addEventListener('click', () => {
  sfx.click();
  document.getElementById('how').classList.toggle('hidden');
});
document.getElementById('btn-mute').addEventListener('click', () => {
  state.muted = !state.muted;
  updateMuteLabel();
});

// ---------------------------------------------------------------- main loop
let last = performance.now();
function loop(now) {
  const dtMs = Math.min(50, now - last);
  last = now;
  update(dtMs / 1000);
  render();
  requestAnimationFrame(loop);
}
updateMuteLabel();
addLog('Selamat datang di Stadion Gelora Nusantara! Laga malam segera dimulai.');
show('menu');
requestAnimationFrame(loop);

// Test-only hooks (local Playwright verification; not used by gameplay).
// NOTE: homePlayers/awayPlayers are re-created on every kickoff reset, so
// they are exposed through getters — a plain reference here would go stale
// after the first startMatch() and the tests would read frozen players.
window.__gol = {
  state,
  ball,
  get homePlayers() { return homePlayers; },
  get awayPlayers() { return awayPlayers; },
  debugPlaceBall(x, y, vx, vy) {
    ball.x = x; ball.y = y; ball.vx = vx || 0; ball.vy = vy || 0;
  },
  debugStart() { startMatch(); },
};
