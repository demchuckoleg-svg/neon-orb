import { CONFIG } from '../config.js';
import { clamp, lerp } from '../math.js';
import { endSkim, pushEvent } from './track.js';
import { startHitStop } from './orbs.js';

// ---- Combat helpers ---------------------------------------------------
function kbResistance(integrity) {
  const C = CONFIG.combat;
  if (integrity >= C.integrityHigh) return C.resHigh;
  if (integrity >= C.integrityLow) return lerp(C.resMid, C.resHigh, (integrity - C.integrityLow) / (C.integrityHigh - C.integrityLow));
  return C.resMid * (integrity / C.integrityLow);   // near zero at 0%
}
function setNormal(o, ax, ay, comp, tangentKeep) {
  const vn = o.vx * ax + o.vy * ay, pre = Math.hypot(o.vx, o.vy);
  const tx = (o.vx - vn * ax) * tangentKeep, ty = (o.vy - vn * ay) * tangentKeep;
  o.vx = tx + ax * comp; o.vy = ty + ay * comp;
  const sp = Math.hypot(o.vx, o.vy), cap = Math.max(CONFIG.combat.kbMaxSpeed, pre);   // the launch cap never slows you
  if (sp > cap) { o.vx *= cap / sp; o.vy *= cap / sp; }
}
function startLockout(w, o, dur) {
  endSkim(o);o.skimExtra=0;
  o.lockoutDur = dur; o.lockoutTimer = dur;
  o.diBase = Math.atan2(o.vy, o.vx);
  o.squash = 1;
  pushEvent(w, { type: 'lockoutStart', x: o.x, y: o.y, intensity: clamp(dur / 0.5, 0.1, 1), speed: Math.hypot(o.vx, o.vy), duration: dur, a: o.id, b: -1 });
}
function applyDamage(w, o, dmg, x, y) {
  o.integrity = Math.max(0, o.integrity - dmg);
  o.flash = 1;
  if (o.integrity <= 0 && !o.shattered) {
    o.shattered = true;
    pushEvent(w, { type: 'shatterEnter', x: o.x, y: o.y, nx: 0, ny: 0, intensity: 0.8, speed: Math.hypot(o.vx, o.vy), a: o.id, b: -1 });
  }
}
export function koOrb(w, loser, winner, koType, cause, x, y, nx, ny, speed) {
  if (w.phase !== 'play') return;
  loser.alive = false;
  w.scores[winner.id]++;
  const over = w.scores[winner.id] >= CONFIG.match.winScore;
  if (over) w.matchWinner = winner.id;
  w.ko = { type: koType, cause, winner: winner.id, loser: loser.id };
  w.phase = 'roundEnd'; w.phaseTimer = CONFIG.match.roundEnd;
  pushEvent(w, { type: koType, x, y, nx, ny, intensity: clamp(speed / 3000, 0.3, 1), speed, a: winner.id, b: loser.id, cause });
  pushEvent(w, { type: 'roundEnd', x, y, nx: 0, ny: 0, intensity: 1, speed: 0, a: winner.id, b: loser.id,
    koType, scores: w.scores.slice(), matchOver: over });
}

// ---- Orb vs orb resolution -------------------------------------------
export function resolveOrbHit(w, A, B) {
  const C = CONFIG.combat;
  const dx = B.x - A.x, dy = B.y - A.y, dist = Math.hypot(dx, dy) || 1e-6;
  const nx = dx / dist, ny = dy / dist;                       // A -> B
  const aN = A.vx * nx + A.vy * ny, bN = -(B.vx * nx + B.vy * ny);
  const closing = aN + bN;
  if (closing <= 0) return;
  const hx = A.x + nx * A.r, hy = A.y + ny * A.r;
  const mA = A.stats.mass, mB = B.stats.mass;
  const pA = mA * Math.max(0, aN), pB = mB * Math.max(0, bN);
  const hi = Math.max(pA, pB), lo = Math.min(pA, pB);
  const ratio = hi / Math.max(lo, 1);
  const cooling = (w.t - w.lastOrbHitT) < C.pairCooldown;
  const intensity = clamp(closing / C.dmgRefClosing, 0.05, 1);
  const sA = Math.hypot(A.vx, A.vy), sB = Math.hypot(B.vx, B.vy);
  const sev = clamp((closing - C.grazeSpeed) / (C.dmgRefClosing - C.grazeSpeed), 0, 1);
  const mul = C.damageMul;

  // --- Graze / re-contact: soft impulse bounce, trivial damage ---
  const grazeLim = (A.armed || B.armed) ? C.grazeSpeed * C.reboundGrazeMul : C.grazeSpeed;   // a rush that connects is a real hit
  if (cooling || closing < grazeLim) {
    const j = (1 + C.grazeRestitution) * closing / (1 / mA + 1 / mB);
    A.vx -= j / mA * nx; A.vy -= j / mA * ny; B.vx += j / mB * nx; B.vy += j / mB * ny;
    if (!cooling) {
      const loser = pA <= pB ? A : B;
      const dmg = C.grazeDamage * clamp(closing / C.grazeSpeed, 0.2, 1) * mul;
      applyDamage(w, loser, dmg, hx, hy);
      A.lastHitAt = B.lastHitAt = w.t;
      startLockout(w, A, C.grazeLockout); startLockout(w, B, C.grazeLockout);
      pushEvent(w, { type: 'graze', x: hx, y: hy, nx, ny, intensity, speed: closing, a: A.id, b: B.id, dmg, loser: loser.id });
      w.lastOrbHitT = w.t;
    }
    return;
  }
  w.lastOrbHitT = w.t;
  A.lastHitAt = B.lastHitAt = w.t;
  noteHit(A, B);

  // --- Dominance ---
  const isClash = ratio < C.clashRatio;
  let dom = null, los = null;
  if (!isClash) { dom = pA > pB ? A : B; los = dom === A ? B : A; }

  // --- Core Shatter KO via clean hit on a shattered orb ---
  let koLoser = null;
  if ((A.shattered || B.shattered) && closing >= C.shatterMinClosing) {
    if (A.shattered && B.shattered) koLoser = sA >= sB ? B : A;       // faster orb wins
    else {
      const sh = A.shattered ? A : B;
      if (isClash || los === sh) koLoser = sh;
    }
  }

  if (koLoser) {
    const winner = koLoser === A ? B : A;
    const m = winner === A ? { x: nx, y: ny } : { x: -nx, y: -ny };   // winner -> loser
    const dnOld = winner.vx * m.x + winner.vy * m.y;
    setNormal(winner, m.x, m.y, Math.min(dnOld * (1 - C.domBrake), 0), 1);
    winner.lastRole = 'dom'; koLoser.lastRole = 'loser';
    startHitStop(w, C.hitStopKO);
    koOrb(w, koLoser, winner, 'coreShatter', 'hit', hx, hy, m.x, m.y, closing);
    startLockout(w, winner, C.lockout * C.domLockoutFrac);
    return;
  }

  if (isClash) {
    const base = lerp(C.clashDmg[0], C.clashDmg[1], sev) * mul;
    // Relative speed: each orb takes damage in proportion to the momentum the *other* orb brought in.
    // 2 × share is 1 for an exactly even hit; clashSkew sets how hard that bites (0 = both take the same).
    const tot = Math.max(pA + pB, 1), wA = 2 * pB / tot, wB = 2 * pA / tot, sk = C.clashSkew;
    const dmgA = base * Math.pow(wA, sk) * chainMul(B), dmgB = base * Math.pow(wB, sk) * chainMul(A);   // your chain hurts them
    applyDamage(w, A, dmgA, hx, hy); applyDamage(w, B, dmgB, hx, hy);
    const resA = kbResistance(A.integrity), resB = kbResistance(B.integrity);
    const kfA = C.kbMin + (C.kbMax - C.kbMin) * (1 - resA), kfB = C.kbMin + (C.kbMax - C.kbMin) * (1 - resB);
    const popFloor = C.minPopSpeed * 0.6;
    // ...and the slower orb is thrown back harder than the faster one
    setNormal(A, -nx, -ny, Math.max(closing * C.clashShare * (C.clashBase + kfA) * C.kbMul * Math.pow(wA, sk / 2), popFloor), C.tangentKeep);
    setNormal(B, nx, ny, Math.max(closing * C.clashShare * (C.clashBase + kfB) * C.kbMul * Math.pow(wB, sk / 2), popFloor), C.tangentKeep);
    if (C.clashSpeedKeep > 0) {        // dead-stop clash: both recoil at a fraction of their incoming speed
      for (const [o, s0] of [[A, sA], [B, sB]]) { const s = Math.hypot(o.vx, o.vy) || 1, k = s0 * C.clashSpeedKeep / s; o.vx *= k; o.vy *= k; }
    }
    A.lastRole = B.lastRole = 'clash';
    pushEvent(w, { type: 'clash', x: hx, y: hy, nx, ny, intensity, speed: closing, a: A.id, b: B.id, dmgA, dmgB, ratio, chainA: A.chain, chainB: B.chain });
    startHitStop(w, C.hitStopClash);
    startLockout(w, A, Math.max(C.lockout * C.clashLockoutMul * (1 + C.lockoutLowBonus * (1 - resA)), A.shattered ? C.shatterLockoutMin : 0));
    startLockout(w, B, Math.max(C.lockout * C.clashLockoutMul * (1 + C.lockoutLowBonus * (1 - resB)), B.shattered ? C.shatterLockoutMin : 0));
    openRebound(A, B); openRebound(B, A);
    return;
  }

  // Dominant hit
  const m = dom === A ? { x: nx, y: ny } : { x: -nx, y: -ny };         // dom -> loser
  const dmgDom = lerp(C.domChip[0], C.domChip[1], sev) * mul;
  const dmgLos = lerp(C.loserDmg[0], C.loserDmg[1], sev) * mul * chainMul(dom);
  applyDamage(w, dom, dmgDom, hx, hy); applyDamage(w, los, dmgLos, hx, hy);
  const res = kbResistance(los.integrity);
  const kf = C.kbMin + (C.kbMax - C.kbMin) * (1 - res);
  const lnOld = los.vx * m.x + los.vy * m.y;
  const dnOld = dom.vx * m.x + dom.vy * m.y;
  let dnNew = dnOld * (1 - C.domBrake);
  // launch = health factor × (base + closing speed × multiplier): even a point-blank hit throws them clear
  const lnNew = Math.max(kf * (C.kbBase + closing * C.kbMul), lnOld, dnNew + C.sepSpeed, C.minPopSpeed);
  dnNew = Math.min(dnNew, lnNew - C.sepSpeed);
  setNormal(los, m.x, m.y, lnNew, C.tangentKeep);
  setNormal(dom, m.x, m.y, dnNew, 1);
  dom.lastRole = 'dom'; los.lastRole = 'loser';
  pushEvent(w, { type: 'dominantHit', x: hx, y: hy, nx: m.x, ny: m.y, intensity, speed: closing, a: dom.id, b: los.id, dmgDom, dmgLoser: dmgLos, ratio, chain: dom.chain });
  startHitStop(w, C.hitStopDom);
  startLockout(w, los, Math.max(C.lockout * (1 + C.lockoutLowBonus * (1 - res)), los.shattered ? C.shatterLockoutMin : 0));
  startLockout(w, dom, C.lockout * C.domLockoutFrac);
  openRebound(dom, los); openRebound(los, dom);
}

// Rebound bookkeeping. A hit landed while your Rebound Return is "armed" (you flicked back after the
// previous hit) extends your chain; any other hit resets it.
function openRebound(o, foe) { o.rebound = CONFIG.combat.reboundWindow; o.reboundFoe = foe.id; }
function chainMul(o) {
  const C = CONFIG.combat;
  return 1 + C.reboundChainBonus * Math.min(o.chain, C.reboundChainMax);
}
function noteHit(A, B) {
  for (const o of [A, B]) { o.chain = o.armed ? Math.min(o.chain + 1, 9) : 0; o.armed = false; }
}
