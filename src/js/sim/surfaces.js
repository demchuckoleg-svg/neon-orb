import { CONFIG, STEP } from '../config.js';
import { TAU, clamp, wrapPi } from '../math.js';
import { driveEvent, endSkim, pushEvent, touchSurface } from './track.js';
import { startHitStop } from './orbs.js';
import { HIT, sweepCC, sweepCS } from './movement.js';
import { koOrb, resolveOrbHit } from './combat.js';

// ---- Orb vs static geometry --------------------------------------------
function resolveStatic(w, o, col, nx, ny) {
  if(o.vx*nx+o.vy*ny>=0)return;
  const vn = o.vx * nx + o.vy * ny;
  const S = CONFIG.statics, C = CONFIG.combat, T = CONFIG.track;
  const pre = Math.hypot(o.vx, o.vy), impact = -vn;      // impact = speed into the surface
  const hx = o.x - nx * o.r, hy = o.y - ny * o.r;

  if(col.kind==='prism' && pre>=.7*o.stats.topSpeed){
    col.ref.down=6;
    driveEvent(w,o,'break',hx,hy);
    startHitStop(w, T.prismHitStop);
    return;
  }
  // Rail grind: a shallow contact turns the velocity to follow the rail, charges speed gently up to
  // railCap × topSpeed, and sets railGrace so you can peel off or Rail-Kick with a speed advantage.
  if (col.kind === 'rail' && impact < Math.max(T.grindSpeed, pre * T.grindSin)) {
    o.vx -= (1 + T.grindRestitution) * vn * nx; o.vy -= (1 + T.grindRestitution) * vn * ny;
    const post = Math.hypot(o.vx, o.vy) || 1;
    const railMax = o.stats.topSpeed * T.railCap;
    const outSpd = pre < railMax ? Math.min(railMax, pre + T.railAccel * STEP * 2.5) : pre;
    o.vx = o.vx / post * outSpd; o.vy = o.vy / post * outSpd;
    o.grinding = 0.08; o.railGrace = T.railGrace; o.railNx = nx; o.railNy = ny;
    col.ref.flash = Math.max(col.ref.flash, 0.55); col.ref.hitU = railU(col.ref, hx, hy);
    if (o.lockoutTimer > 0) o.diBase = Math.atan2(o.vy, o.vx);
    if (o.grindCd <= 0 && outSpd > 450) {
      o.grindCd = 0.045;
      pushEvent(w, { type: 'grind', x: hx, y: hy, nx, ny, intensity: clamp(outSpd / 2600, 0.1, 1), speed: outSpd, a: o.id, b: -1 });
    }
    return;                                              // grinding is never a slam
  }

  if (col.kind === 'rail' || col.kind === 'wall' || col.kind === 'mono') touchSurface(o, impact < 240);
  o.vx -= 2 * vn * nx; o.vy -= 2 * vn * ny;
  const post = Math.hypot(o.vx, o.vy) || 1;
  let out;
  if (col.kind === 'bumper') out = Math.max(Math.min(Math.max(pre * T.bumperKick, T.bumperMin), o.stats.topSpeed * T.bumperCap), pre);
  else out = pre * (col.kind === 'mono' ? S.monolith : col.kind === 'pillar' ? S.pillar : col.kind === 'rail' ? T.railKeep : S.wall);
  o.vx = o.vx / post * out; o.vy = o.vy / post * out;
  if (col.ref) col.ref.flash = 1;
  if (col.kind === 'rail') col.ref.hitU = railU(col.ref, hx, hy);
  if (o.lockoutTimer > 0) o.diBase = Math.atan2(o.vy, o.vx);
  if (impact > S.fxMinSpeed || col.kind === 'bumper') {
    const type = col.kind === 'mono' ? 'monolithHit' : col.kind === 'pillar' ? 'pillarHit' : col.kind === 'rail' ? 'railHit'
      : col.kind === 'bumper' ? 'bumperHit' : 'wallHit';
    pushEvent(w, { type, x: hx, y: hy, nx, ny, intensity: clamp((col.kind === 'bumper' ? out : impact) / 3000, 0.05, 1), speed: impact, a: o.id, b: -1 });
    if (col.kind === 'bumper' && out > 1300) startHitStop(w, T.bumperHitStop);
  }
  if (o.shattered && o.lockoutTimer > 0 && impact >= C.slamMinSpeed && w.phase === 'play') {
    startHitStop(w, C.hitStopKO);
    koOrb(w, o, w.orbs[1 - o.id], 'coreShatter', 'slam', hx, hy, nx, ny, impact);
  }
}

// Position along a rail (0..len) nearest to a point — used for hit ripples.
export function railU(rc, x, y) {
  if (rc.type === 'line') return clamp((x - rc.ax) * (rc.bx - rc.ax) / rc.len + (y - rc.ay) * (rc.by - rc.ay) / rc.len, 0, rc.len);
  let a = Math.atan2(y - rc.y, x - rc.x);
  while (a < rc.a0) a += TAU;
  while (a > rc.a0 + TAU) a -= TAU;
  return clamp((a - rc.a0) * rc.R, 0, rc.len);
}

// Boost pads: while an orb's center is on a pad and it isn't moving against it, push it along
// the pad up to boostCap × top speed. Fires a 'boost' event once per pad entry.
export function applyBoosts(w, dt) {
  const T = CONFIG.track;
  for (const o of w.orbs) {
    if (!o.alive) continue;
    if (o.boost > 0) o.boost = Math.max(0, o.boost - dt);
    if (o.grindCd > 0) o.grindCd = Math.max(0, o.grindCd - dt);
    let on = -1;
    for (let i = 0; i < w.boosts.length; i++) {
      const b = w.boosts[i], rx = o.x - b.x, ry = o.y - b.y;
      const u = rx * b.ux + ry * b.uy, v = -rx * b.uy + ry * b.ux;
      if (Math.abs(u) <= b.len / 2 && Math.abs(v) <= b.wid / 2) { on = i; break; }
    }
    if (on >= 0) {
      const b = w.boosts[on], along = o.vx * b.ux + o.vy * b.uy;
      if (along > -200) {
        const cap = o.stats.topSpeed * T.boostCap;
        if (along < cap) {
          const add = Math.min(T.boostAccel * dt, cap - along);
          o.vx += b.ux * add; o.vy += b.uy * add;
        }
        // pull the heading toward the pad direction a little so pads feel like rails of light
        const sp = Math.hypot(o.vx, o.vy) || 1, cur = Math.atan2(o.vy, o.vx), tgt = Math.atan2(b.uy, b.ux);
        const na = cur + clamp(wrapPi(tgt - cur), -2.2 * dt, 2.2 * dt);
        o.vx = Math.cos(na) * sp; o.vy = Math.sin(na) * sp;
        endSkim(o);o.skimExtra=0;
        o.boost = 0.45;
        b.flash = 1;
        if (o.onPad !== on) pushEvent(w, { type: 'boost', x: o.x, y: o.y, nx: b.ux, ny: b.uy, intensity: clamp(sp / cap, 0.2, 1), speed: sp, a: o.id, b: on });
      }
    }
    o.onPad = on;
  }
  for (const b of w.boosts) if (b.flash > 0) b.flash = Math.max(0, b.flash - dt * 2.5);
}

// ---- Event-driven continuous movement ------------------------------------
export function moveAndCollide(w, dt) {
  const orbs = w.orbs, A = orbs[0], B = orbs[1], sts = w.statics;
  let rem = dt;
  for (let it = 0; it < 8 && rem > 1e-7; it++) {
    let bestT = rem, ev = 0, evOrb = null, evCol = null, enx = 0, eny = 0;
    if (w.phase === 'play' && A.alive && B.alive) {
      const t = sweepCC(B.x - A.x, B.y - A.y, B.vx - A.vx, B.vy - A.vy, A.r + B.r, bestT);
      if (t >= 0) { bestT = t; ev = 1; }
    }
    for (const o of orbs) {
      if (!o.alive) continue;
      const ex = o.vx * bestT, ey = o.vy * bestT;
      const minx = Math.min(o.x, o.x + ex) - o.r, maxx = Math.max(o.x, o.x + ex) + o.r;
      const miny = Math.min(o.y, o.y + ey) - o.r, maxy = Math.max(o.y, o.y + ey) + o.r;
      for (let i = 0; i < sts.length; i++) {
        const c = sts[i];
        if(c.kind==='prism'&&c.ref.down>0)continue;
        if (c.maxx < minx || c.minx > maxx || c.maxy < miny || c.miny > maxy) continue;
        let t, nx, ny;
        if (c.t === 0) {
          t = sweepCS(o.x, o.y, o.vx, o.vy, o.r, c, bestT);
          nx = HIT.nx; ny = HIT.ny;
        } else {
          t = sweepCC(c.x - o.x, c.y - o.y, -o.vx, -o.vy, o.r + c.pr, bestT);
          if (t >= 0) {
            const px = o.x + o.vx * t - c.x, py = o.y + o.vy * t - c.y, d = Math.hypot(px, py);
            if (d > 1e-6) { nx = px / d; ny = py / d; } else { const sp = Math.hypot(o.vx, o.vy) || 1; nx = -o.vx / sp; ny = -o.vy / sp; }
          }
        }
        if (t >= 0 && (t < bestT || (ev === 0 && t <= bestT))) { bestT = t; ev = 2; evOrb = o; evCol = c; enx = nx; eny = ny; }
      }
    }
    for (const o of orbs) if (o.alive) { o.x += o.vx * bestT; o.y += o.vy * bestT; }
    rem -= bestT;
    if (ev === 0) break;
    if (ev === 1) resolveOrbHit(w, A, B);
    else resolveStatic(w, evOrb, evCol, enx, eny);
  }
  if (rem > 1e-7) for (const o of orbs) if (o.alive) { o.x += o.vx * rem; o.y += o.vy * rem; }
}

// Safety net: push anything that ended overlapping a static or the other orb back out.
export function depenetrate(w) {
  for (const o of w.orbs) {
    if (!o.alive) continue;
    for (const c of w.statics) {
      if(c.kind==='prism'&&c.ref.down>0)continue;
      if (c.t === 1) {
        const dx = o.x - c.x, dy = o.y - c.y, d = Math.hypot(dx, dy), R = o.r + c.pr;
        if (d < R - 0.01 && d > 1e-6) { o.x = c.x + dx / d * R; o.y = c.y + dy / d * R; }
      } else {
        const u = clamp((o.x - c.ax) * c.dx + (o.y - c.ay) * c.dy, 0, c.len);
        const qx = c.ax + c.dx * u, qy = c.ay + c.dy * u;
        const dx = o.x - qx, dy = o.y - qy, d = Math.hypot(dx, dy);
        if (d < o.r - 0.01 && d > 1e-6) { o.x = qx + dx / d * o.r; o.y = qy + dy / d * o.r; }
      }
    }
  }
  const A = w.orbs[0], B = w.orbs[1];
  if (w.phase === 'play' && A.alive && B.alive) {
    const dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy), R = A.r + B.r;
    if (d < R - 0.5 && d > 1e-6) {
      const push = (R - d) / 2;
      A.x -= dx / d * push; A.y -= dy / d * push; B.x += dx / d * push; B.y += dy / d * push;
    }
  }
}

export function checkRingOut(w) {
  const Ar = w.arena;
  for (const o of w.orbs) {
    if (!o.alive) continue;
    if (o.x >= 0 && o.x <= Ar.w && o.y >= 0 && o.y <= Ar.h) continue;
    const x = clamp(o.x, 0, Ar.w), y = clamp(o.y, 0, Ar.h);
    const nx = o.x < 0 ? 1 : o.x > Ar.w ? -1 : 0, ny = o.y < 0 ? 1 : o.y > Ar.h ? -1 : 0;
    if (w.phase === 'play') {
      startHitStop(w, CONFIG.combat.hitStopKO);
      koOrb(w, o, w.orbs[1 - o.id], 'ringOut', 'rift', x, y, nx, ny, Math.hypot(o.vx, o.vy));
    } else o.alive = false;
  }
}
