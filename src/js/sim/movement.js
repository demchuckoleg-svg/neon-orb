import { CONFIG } from '../config.js';
import { DEG, clamp, wrapPi } from '../math.js';
import { SKIM, pushEvent } from './track.js';
import { startHitStop } from './orbs.js';

// ---- Swept collision primitives -------------------------------------
// Circle (mover) vs circle (target): d = target-mover position, v = target-mover velocity.
// Returns time of impact in [0,tmax] or -1. Requires approaching motion.
export function sweepCC(dx, dy, vx, vy, R, tmax) {
  const c = dx * dx + dy * dy - R * R;
  const b = dx * vx + dy * vy;
  if (c < 0) return b < 0 ? 0 : -1;       // already overlapping: hit only if closing
  if (b >= 0) return -1;
  const a = vx * vx + vy * vy;
  if (a < 1e-9) return -1;
  const disc = b * b - a * c;
  if (disc < 0) return -1;
  const t = (-b - Math.sqrt(disc)) / a;
  return t <= tmax ? Math.max(0, t) : -1;
}
export const HIT = { nx: 0, ny: 0 };
// Moving circle vs segment body (endpoints are separate point colliders). Normal points toward the mover.
export function sweepCS(px, py, vx, vy, R, s, tmax) {
  const rx = px - s.ax, ry = py - s.ay;
  const s0 = rx * s.nx + ry * s.ny, vn = vx * s.nx + vy * s.ny;
  const side = s0 >= 0 ? 1 : -1, as0 = Math.abs(s0);
  if (vn * side >= -1e-9) return -1;
  if (as0 >= R) {
    const t = (R * side - s0) / vn;
    if (t < 0 || t > tmax) return -1;
    const u = (rx + vx * t) * s.dx + (ry + vy * t) * s.dy;
    if (u < 0 || u > s.len) return -1;
    HIT.nx = s.nx * side; HIT.ny = s.ny * side;
    return t;
  }
  const u = rx * s.dx + ry * s.dy;
  if (u < 0 || u > s.len) return -1;
  HIT.nx = s.nx * side; HIT.ny = s.ny * side;
  return 0;
}

// Helper: is the orb currently grinding or close enough to a rail to execute a Rail-Kick reversal?
function nearRail(w, o) {
  if (o.grinding > 0) return true;
  const reach = o.r + CONFIG.track.railKickReach;
  for (let i = 0; i < w.statics.length; i++) {
    const c = w.statics[i];
    if (c.kind !== 'rail') continue;
    if (o.x < c.minx - reach || o.x > c.maxx + reach || o.y < c.miny - reach || o.y > c.maxy + reach) continue;
    let d;
    if (c.t === 1) d = Math.hypot(o.x - c.x, o.y - c.y) - c.pr;
    else {
      const u = clamp((o.x - c.ax) * c.dx + (o.y - c.ay) * c.dy, 0, c.len);
      d = Math.hypot(o.x - (c.ax + c.dx * u), o.y - (c.ay + c.dy * u));
    }
    if (d <= reach) return true;
  }
  return false;
}

// ---- Orb steering (velocity only; positions are integrated in moveAndCollide)
export function steerOrb(w, o, inp, dt) {
  const S = o.stats, M = CONFIG.move, C = CONFIG.combat, T = CONFIG.track;
  if (o.snapCooldown > 0) o.snapCooldown = Math.max(0, o.snapCooldown - dt);
  if (o.squash > 0) o.squash = Math.max(0, o.squash - dt * 6);
  if (o.flash > 0) o.flash = Math.max(0, o.flash - dt * 4.5);
  if (o.grinding > 0) o.grinding = Math.max(0, o.grinding - dt);
  if (o.railGrace > 0) o.railGrace = Math.max(0, o.railGrace - dt);
  if (o.snapBuf > 0) o.snapBuf = Math.max(0, o.snapBuf - dt);

  let control = 1, prog = 1;
  if (o.rebound > 0) o.rebound = Math.max(0, o.rebound - dt);
  if (o.lockoutTimer > 0) {
    o.lockoutTimer = Math.max(0, o.lockoutTimer - dt);
    prog = o.lockoutDur > 0 ? 1 - o.lockoutTimer / o.lockoutDur : 1;
    control = prog < 0.75 ? 0 : (prog - 0.75) / 0.25;
    applyDI(o, inp, dt, C);
  }

  // Buffer sharp reverse flicks (or explicit touch/mouse flick velocity) for snapBuffer seconds
  // so flicking slightly before lockout cancel or snap cooldown opens fires on the exact legal frame.
  const spd0 = Math.hypot(o.vx, o.vy);
  if (spd0 > 200 && (inp.mag > 0.5 || inp.flick)) {
    const fxIn = inp.flick ? inp.flickX : inp.x, fyIn = inp.flick ? inp.flickY : inp.y;
    const flen = Math.hypot(fxIn, fyIn);
    if (flen > 0.01) {
      const ux = fxIn / flen, uy = fyIn / flen;
      const turn0 = Math.acos(clamp((o.vx * ux + o.vy * uy) / spd0, -1, 1));
      if (turn0 > M.snapMinAngle * 0.85) {
        o.snapBuf = M.snapBuffer; o.snapBufX = ux; o.snapBufY = uy;
      }
    }
  }

  // Rush (Rebound Return): steer at the opponent right after a hit to whip back in for a follow-up.
  const rbActive = (inp.mag > 0.5 || o.snapBuf > 0) && !inp.noRush;
  if (o.rebound > 0 && !o.armed && rbActive && prog >= C.reboundCancelAt && o.reboundFoe >= 0 && o.chain < C.reboundMaxChain) {
    const f = w.orbs[o.reboundFoe];
    if (f.alive && spd0 > 200) {
      const rx = o.snapBuf > 0 ? o.snapBufX : inp.x, ry = o.snapBuf > 0 ? o.snapBufY : inp.y;
      const fx = f.x - o.x, fy = f.y - o.y, fd = Math.hypot(fx, fy) || 1;
      const cdx = o.vx / spd0, cdy = o.vy / spd0;
      const turn = Math.acos(clamp(cdx * rx + cdy * ry, -1, 1));
      const toFoe = Math.acos(clamp((rx * fx + ry * fy) / fd, -1, 1));
      if (turn >= C.reboundTurnMin * DEG && toFoe < C.reboundCone * DEG) {
        // aim help: pull the flick up to reboundAimDeg toward the opponent's predicted spot
        const lead = clamp(fd / 2600, 0, 0.18), px = f.x + f.vx * lead - o.x, py = f.y + f.vy * lead - o.y;
        const aIn = Math.atan2(ry, rx), aF = Math.atan2(py, px);
        const a = aIn + clamp(wrapPi(aF - aIn), -C.reboundAimDeg * DEG, C.reboundAimDeg * DEG);
        // always out-run the rival: at least catchUp faster than they are flying away from us
        const away = (f.vx * fx + f.vy * fy) / fd;
        const kept = Math.min(Math.max(spd0 * C.reboundKeep, C.reboundMinSpeed, away + C.reboundCatchUp), Math.max(o.stats.topSpeed * C.reboundMaxMul, spd0));
        o.vx = Math.cos(a) * kept; o.vy = Math.sin(a) * kept;
        o.lockoutTimer = 0; o.lockoutDur = 0; o.armed = true; o.rebound = 0; o.snapBuf = 0;
        o.snapCooldown = Math.max(o.snapCooldown, 0.12);
        pushEvent(w, { type: 'reboundSnap', x: o.x, y: o.y, nx: Math.cos(a), ny: Math.sin(a), intensity: clamp(kept / 2600, 0.3, 1), speed: kept, a: o.id, b: f.id, chain: o.chain });
        startHitStop(w, C.reboundHitStop);
        return;
      }
    }
  }
  // armed state expires if the follow-up whiffs
  if (o.armed && o.rebound <= 0 && w.t - o.lastHitAt > C.reboundWindow + 0.45) { o.armed = false; o.chain = 0; }
  // Comet curve: while a rush is live and you steer roughly at the rival, bend toward where they're going,
  // so an overshoot swings back around for another strike.
  if (o.armed && C.reboundHoming > 0 && o.reboundFoe >= 0 && inp.mag > 0.3) {
    const f = w.orbs[o.reboundFoe], sp = Math.hypot(o.vx, o.vy);
    const fx = f.x - o.x, fy = f.y - o.y, fd = Math.hypot(fx, fy) || 1;
    if (f.alive && sp > 200 && (inp.x * fx + inp.y * fy) / fd > 0) {
      const lead = clamp(fd / sp, 0, 0.3), tx = f.x + f.vx * lead - o.x, ty = f.y + f.vy * lead - o.y;
      const cur = Math.atan2(o.vy, o.vx), a = cur + clamp(wrapPi(Math.atan2(ty, tx) - cur), -C.reboundHoming * dt, C.reboundHoming * dt);
      o.vx = Math.cos(a) * sp; o.vy = Math.sin(a) * sp;
    }
  }

  const spd = Math.hypot(o.vx, o.vy);
  // Check buffered or live Air-Kick Snap / Rail-Kick reversal
  if (spd > M.snapMinSpeed && control >= 0.95 && o.snapCooldown <= 0) {
    const useBuf = o.snapBuf > 0;
    const sx = useBuf ? o.snapBufX : inp.x, sy = useBuf ? o.snapBufY : inp.y;
    if (useBuf || inp.mag > M.inputDeadzone) {
      const angleDiff = Math.acos(clamp((o.vx * sx + o.vy * sy) / spd, -1, 1));
      if (angleDiff > M.snapMinAngle) {
        const isRailKick = nearRail(w, o);
        const kept = isRailKick
          ? Math.min(Math.max(spd * T.railKickKeep, M.snapMinKeepSpeed), Math.max(S.topSpeed * T.railKickCap, spd))
          : Math.max(spd * S.snapKeep, M.snapMinKeepSpeed);
        o.vx = sx * kept; o.vy = sy * kept;
        o.snapCooldown = S.snapCooldown;
        o.snapBuf = 0;
        if (isRailKick) {
          o.grinding = 0; o.railGrace = T.railGrace;
          pushEvent(w, { type: 'railKick', x: o.x, y: o.y, nx: sx, ny: sy, intensity: clamp(kept / 2600, 0.35, 1), speed: kept, a: o.id, b: -1 });
          startHitStop(w, T.railKickHitStop);
        } else {
          pushEvent(w, { type: 'snap', x: o.x, y: o.y, nx: sx, ny: sy, intensity: clamp(spd / 3000, 0.1, 1), speed: spd, a: o.id, b: -1 });
          startHitStop(w, M.snapHitStop);
        }
        return;
      }
    }
  }

  if (inp.mag > M.inputDeadzone && control > 0) {
    const targetSpd = S.topSpeed * inp.mag * (1 + SKIM.maxGain * o.skim);
    if (spd < M.standStartSpeed) {
      o.vx += inp.x * S.accel * control * dt;
      o.vy += inp.y * S.accel * control * dt;
    } else {
      const cdx = o.vx / spd, cdy = o.vy / spd;
      const angleDiff = Math.acos(clamp(cdx * inp.x + cdy * inp.y, -1, 1));

      // Slingshot peel-off: flicking sharply inward away from a rail detaches cleanly at 100% speed
      if (o.grinding > 0 && control >= 0.95 && angleDiff > 1.05 && (inp.x * o.railNx + inp.y * o.railNy) > 0.62) {
        o.vx = inp.x * spd; o.vy = inp.y * spd;
        o.grinding = 0; o.railGrace = T.railGrace;
        return;
      }

      // Speed-preserving vector carving with speed-dependent turn commitment & tight-spin bleed
      const curA = Math.atan2(cdy, cdx);
      // Bias the steering target as well, so a held stick doesn't cancel
      // the pull on the next step. A radial exit always stays straight.
      let targetA = Math.atan2(inp.y, inp.x);
      for (const b of w.wells) {
        const dx = b.x - o.x, dy = b.y - o.y, d = Math.hypot(dx, dy);
        if (d < b.r && d > 1) targetA += .75 * (1 - d / b.r) * (inp.x * dy - inp.y * dx) / d;
      }
      const diff = wrapPi(targetA - curA);
      const sf = spd / Math.max(1, S.topSpeed);
      const maxTurn = (S.handling / (1 + M.handlingSpeedCurve * sf * sf)) * control * dt;
      const newA = curA + Math.sign(diff) * Math.min(Math.abs(diff), maxTurn);
      let newSpd = spd;
      if (newSpd < targetSpd) {
        newSpd = Math.min(targetSpd, newSpd + S.accel * control * dt * (1 + .55 * o.skim));
        if (o.skim > 0) o.skimExtra += Math.max(0, newSpd - Math.max(spd, S.topSpeed));
      } else if (S.overAccel > 0 && inp.mag >= M.overdriveMag) {
        // Overdrive: no speed cap. Stick held fully out keeps every bit of speed, and going straight
        // keeps building it (more slowly). Turning still bleeds it through carve loss and spin bleed below.
        // the push halves for every overHalf of speed past top: strong at first, then ever slower, never capped
        const fall = S.overHalf > 0 ? Math.pow(0.5, Math.max(0, newSpd - S.topSpeed) / S.overHalf) : 1;
        if (angleDiff < M.overdriveCone) newSpd += S.overAccel * fall * control * dt;
      } else {
        const brakeMul = o.armed ? 0 : o.railGrace > 0 ? 0.25 : 1;   // a live rush keeps its speed until it lands
        newSpd = Math.max(targetSpd, newSpd - S.accel * M.overspeedBrake * brakeMul * dt);
      }
      // Gentle carve loss at shallow angles; stronger spin bleed when circling tightly (>45°) at speed
      const sharp = clamp((angleDiff - 0.78) / 1.4, 0, 1);
      newSpd *= 1 - (Math.min(angleDiff, 1.5) * M.carveLoss + sharp * sharp * M.spinBleed * Math.min(sf, 1.2)) * dt;
      o.vx = Math.cos(newA) * newSpd; o.vy = Math.sin(newA) * newSpd;
    }
  } else {
    const drag = Math.exp(-(o.lockoutTimer > 0 ? M.lockoutDrag : M.glideDrag) * dt);
    o.vx *= drag; o.vy *= drag;
  }
}

// Directional Influence: during lockout the stick nudges launch heading by up to diMaxDeg (strongest perpendicular).
function applyDI(o, inp, dt, C) {
  if (inp.mag < 0.2) return;
  const spd = Math.hypot(o.vx, o.vy);
  if (spd < 50) return;
  const delta = Math.sin(wrapPi(Math.atan2(inp.y, inp.x) - o.diBase)) * C.diMaxDeg * DEG * inp.mag;
  const cur = Math.atan2(o.vy, o.vx);
  const diff = wrapPi(o.diBase + delta - cur);
  const a = cur + clamp(diff, -C.diRate * dt, C.diRate * dt);
  o.vx = Math.cos(a) * spd; o.vy = Math.sin(a) * spd;
}
