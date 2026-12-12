import { CONFIG } from '../config.js';
import { pushEvent, resetDrive } from './track.js';

export function addSegment(w, ax, ay, bx, by, kind, ref) {
  const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
  const seg = { t: 0, kind, ref, ax, ay, bx, by, dx: dx / len, dy: dy / len, len, nx: -dy / len, ny: dx / len,
    minx: Math.min(ax, bx), maxx: Math.max(ax, bx), miny: Math.min(ay, by), maxy: Math.max(ay, by) };
  w.statics.push(seg);
  return seg;
}
export function addPoint(w, x, y, pr, kind, ref) {
  const pt = { t: 1, kind, ref, x, y, pr, minx: x - pr, maxx: x + pr, miny: y - pr, maxy: y + pr };
  w.statics.push(pt);
  return pt;
}

export function createOrb(id) {
  const S = Object.assign({}, CONFIG.stats);
  return {
    id, stats: S, r: S.r, x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0,
    integrity: 100, shattered: false, alive: true,
    snapCooldown: 0, lockoutTimer: 0, lockoutDur: 0, diBase: 0, squash: 0, flash: 0,
    inX: 0, inY: 0, inMag: 0, lastHitAt: -99, lastRole: '', ai: null,
    boost: 0, onPad: -1, grindCd: 0, grinding: 0, railGrace: 0, railNx: 0, railNy: 0,
    snapBuf: 0, snapBufX: 0, snapBufY: 0,
    rebound: 0, reboundFoe: -1, armed: false, chain: 0
  };
}

export function placeOrbs(w) {
  const A = w.arena, sp = w.map.spawn;
  const spots = [[A.cx + sp[0][0], A.cy + sp[0][1]], [A.cx + sp[1][0], A.cy + sp[1][1]]];
  w.orbs.forEach((o, i) => {
    o.x = o.px = spots[i][0]; o.y = o.py = spots[i][1]; o.vx = o.vy = 0;
    o.integrity = 100; o.shattered = false; o.alive = true;
    o.snapCooldown = o.lockoutTimer = o.lockoutDur = o.squash = o.flash = 0;
    o.inX = o.inY = o.inMag = 0; o.lastHitAt = -99; o.lastRole = '';
    resetDrive(o);
    if (o.ai) { o.ai.roundStart=w.t; o.ai.mode = 'build'; o.ai.timer = 0.2; o.ai.until = 0; o.ai.mag = 0; }
  });
  for(const p of w.prisms)p.flash=p.down=0;
  for (const p of w.pillars) p.flash = 0;
  for (const m of w.monoliths) m.flash = 0;
  for (const s of w.walls) s.flash = 0;
  for (const r of w.rails) r.flash = 0;
  for (const b of w.boosts) b.flash = 0;
  for (const b of w.bumpers) b.flash = 0;
  for (const o of w.orbs) { o.boost = 0; o.onPad = -1; o.grindCd = 0; o.rebound = 0; o.armed = false; o.chain = 0; if (o.ai) { o.ai.path = []; o.ai.pathT = -99; o.ai.route = -1; o.ai.via = -1; } }
}

export function startMatch(w) {
  w.scores = [0, 0]; w.round = 0; w.matchWinner = -1; w.t = 0;
  startRound(w);
}
export function startRound(w) {
  placeOrbs(w);
  w.round++; w.ko = null; w.hitStop = 0; w.timeScale = 1; w.goTimer = 0;
  w.phase = 'countdown'; w.phaseTimer = CONFIG.match.countdown;
  pushEvent(w, { type: 'roundStart', round: w.round, countdown: CONFIG.match.countdown, scores: w.scores.slice() });
}

export function startHitStop(w, dur) {
  if (dur <= 0) return;
  w.hitStop = Math.max(w.hitStop, dur);
  pushEvent(w, { type: 'hitStop', duration: dur });
}
