import { CONFIG } from '../config.js';
import { TAU, clamp, rngNext } from '../math.js';
import { navClear, navPath } from './nav.js';

// ---- Bot AI (deterministic; uses world RNG) ---------------------------------
function aiBankTarget(w, o, f) {
  const A = w.arena;
  const fx = f.x + f.vx * 0.35, fy = f.y + f.vy * 0.35;
  let best = null, bestLen = 1e9;
  for (const c of [{ ax: 'x', v: 0 }, { ax: 'x', v: A.w }, { ax: 'y', v: 0 }, { ax: 'y', v: A.h }]) {
    let mx = fx, my = fy, s, hx, hy;
    if (c.ax === 'x') { mx = 2 * c.v - fx; const den = mx - o.x; if (Math.abs(den) < 1e-3) continue; s = (c.v - o.x) / den; hx = c.v; hy = o.y + s * (my - o.y); }
    else { my = 2 * c.v - fy; const den = my - o.y; if (Math.abs(den) < 1e-3) continue; s = (c.v - o.y) / den; hy = c.v; hx = o.x + s * (mx - o.x); }
    if (s <= 0.05 || s >= 1) continue;
    if (hx < 120 || hx > A.w - 120 || hy < 120 || hy > A.h - 120) continue;
    let bad = false;
    for (const r of w.rifts) if (Math.hypot(hx - r.mx, hy - r.my) < r.width / 2 + 200) bad = true;
    if (bad) continue;
    const len = Math.hypot(hx - o.x, hy - o.y) + Math.hypot(fx - hx, fy - hy);
    if (len < bestLen) { bestLen = len; best = { x: hx, y: hy }; }
  }
  return best;
}

// Point a little ahead on a speed-building route (closed loop), in the route's travel direction.
function aiRoutePoint(w, o, rt, dir) {
  const ang = Math.atan2((o.y - rt.y) / rt.ry, (o.x - rt.x) / rt.rx);
  const lead = clamp(520 / Math.max(rt.rx, rt.ry), 0.45, 1.2) * dir;
  return { x: rt.x + Math.cos(ang + lead) * rt.rx, y: rt.y + Math.sin(ang + lead) * rt.ry };
}
function aiNearestRoute(w, o) {
  let best = -1, bd = 1e9;
  w.routes.forEach((rt, i) => {
    const ang = Math.atan2((o.y - rt.y) / rt.ry, (o.x - rt.x) / rt.rx);
    const d = Math.hypot(o.x - (rt.x + Math.cos(ang) * rt.rx), o.y - (rt.y + Math.sin(ang) * rt.ry));
    if (d < bd) { bd = d; best = i; }
  });
  return { i: best, d: bd };
}
// Steer toward (tx,ty): straight if the line is clear, otherwise along an A* path, skipping ahead
// to the farthest waypoint still in clear line of sight (string pulling).
function aiSteer(w, o, ai, tx, ty, low) {
  const N = CONFIG.nav;
  if (navClear(w, o.x, o.y, tx, ty, -1)) { ai.path = []; return { x: tx, y: ty }; }
  const cs = w.nav.cs, gx = Math.floor(tx / cs), gy = Math.floor(ty / cs);
  if (!ai.path.length || w.t - ai.pathT > N.repath || Math.abs(gx - ai.pathGX) + Math.abs(gy - ai.pathGY) > 2) {
    ai.path = navPath(w, o.x, o.y, tx, ty, low ? 30 : 6);
    ai.pathI = 0; ai.pathT = w.t; ai.pathGX = gx; ai.pathGY = gy;
  }
  const p = ai.path;
  if (!p.length) return { x: tx, y: ty };
  while (ai.pathI < p.length - 1 && Math.hypot(p[ai.pathI].x - o.x, p[ai.pathI].y - o.y) < cs * 1.2) ai.pathI++;
  let pick = ai.pathI;
  for (let k = Math.min(p.length - 1, ai.pathI + 12); k > ai.pathI; k--) {
    if (navClear(w, o.x, o.y, p[k].x, p[k].y, -1)) { pick = k; break; }
  }
  return p[pick];
}

// ---- Tactics: per-round personality + track-aware moves --------------------------------
// Racer: rides the outside track along the outer walls (wall skim = overspeed), then cuts in.
// Grinder: hops on a rail, grinds up to rail speed, then peels off at the rival (or Rail-Kicks a chaser).
// Runner: after losing a hit, escapes through a boost pad pointing away, then whips back in at speed.
// Brawler: the classic straight-at-you fighter. Everyone still does a bit of everything.
export const STYLE_NAMES = { brawler: 'BRAWLER', racer: 'RACER', grinder: 'GRINDER', runner: 'RUNNER' };
function rollStyle(w, ai) {
  const avail = ['brawler', 'racer'];
  if (w.rails.some(r => r.len > 700)) avail.push('grinder');
  if (w.boosts.length) avail.push('runner');
  ai.style = avail[Math.min(avail.length - 1, Math.floor(rngNext(w) * avail.length))];
  const lo = ai.style === 'brawler' ? 0.12 : 0.22;
  ai.pref = { rim: lo, grind: lo, escape: lo };
  if (ai.style === 'racer') ai.pref.rim = 0.9;
  if (ai.style === 'grinder') ai.pref.grind = 0.9;
  if (ai.style === 'runner') ai.pref.escape = 0.95;
  ai.styleAt = ai.roundStart; ai.nextRoll = 0;
}

// Outside track: a lane hugging the outer walls (close enough to skim), pushed inward past rift mouths.
function rimFrame(w, o) {
  const A = w.arena, ins = o.r + 20, x0 = ins, x1 = A.w - ins, y0 = ins, y1 = A.h - ins, W = x1 - x0, H = y1 - y0;
  return { ins, x0, x1, y0, y1, W, H, P: 2 * (W + H) };
}
function rimParam(F, x, y) {
  const px = clamp(x, F.x0, F.x1), py = clamp(y, F.y0, F.y1);
  const dt = py - F.y0, dr = F.x1 - px, db = F.y1 - py, dl = px - F.x0, m = Math.min(dt, dr, db, dl);
  if (m === dt) return px - F.x0;
  if (m === dr) return F.W + (py - F.y0);
  if (m === db) return F.W + F.H + (F.x1 - px);
  return 2 * F.W + F.H + (F.y1 - py);
}
function rimTangent(F, s) {
  s = ((s % F.P) + F.P) % F.P;
  return s < F.W ? [1, 0] : s < F.W + F.H ? [0, 1] : s < 2 * F.W + F.H ? [-1, 0] : [0, -1];
}
function rimPoint(w, F, s) {
  s = ((s % F.P) + F.P) % F.P;
  let x, y, side;
  if (s < F.W) { x = F.x0 + s; y = F.y0; side = 'top'; }
  else if (s < F.W + F.H) { x = F.x1; y = F.y0 + s - F.W; side = 'right'; }
  else if (s < 2 * F.W + F.H) { x = F.x1 - (s - F.W - F.H); y = F.y1; side = 'bottom'; }
  else { x = F.x0; y = F.y1 - (s - 2 * F.W - F.H); side = 'left'; }
  for (const r of w.rifts) {
    if (r.side !== side) continue;
    const along = side === 'top' || side === 'bottom' ? x : y;
    if (along > r.p0 - 140 && along < r.p1 + 140) { x += r.ix * 300; y += r.iy * 300; }
  }
  return { x, y };
}

// Rails: closest point, tangent (direction of increasing u) and the normal pointing at (x, y).
function railInfo(rc, x, y) {
  if (rc.type === 'arc') {
    let a = Math.atan2(y - rc.y, x - rc.x);
    while (a < rc.a0) a += TAU;
    while (a >= rc.a0 + TAU) a -= TAU;
    if (a > rc.a1) a = (a - rc.a1 < rc.a0 + TAU - a) ? rc.a1 : rc.a0;
    const c = Math.cos(a), s = Math.sin(a), px = rc.x + c * rc.R, py = rc.y + s * rc.R;
    const side = Math.hypot(x - rc.x, y - rc.y) >= rc.R ? 1 : -1;
    return { u: (a - rc.a0) * rc.R, px, py, tx: -s, ty: c, nx: c * side, ny: s * side, side, dist: Math.hypot(x - px, y - py) };
  }
  const dx = (rc.bx - rc.ax) / rc.len, dy = (rc.by - rc.ay) / rc.len;
  const u = clamp((x - rc.ax) * dx + (y - rc.ay) * dy, 0, rc.len), px = rc.ax + dx * u, py = rc.ay + dy * u;
  const side = ((x - px) * -dy + (y - py) * dx) >= 0 ? 1 : -1;
  return { u, px, py, tx: dx, ty: dy, nx: -dy * side, ny: dx * side, side, dist: Math.hypot(x - px, y - py) };
}
function railAt(rc, u, side) {
  if (rc.type === 'arc') {
    const a = rc.a0 + u / rc.R, c = Math.cos(a), s = Math.sin(a);
    return { x: rc.x + c * rc.R, y: rc.y + s * rc.R, nx: c * side, ny: s * side };
  }
  const dx = (rc.bx - rc.ax) / rc.len, dy = (rc.by - rc.ay) / rc.len;
  return { x: rc.ax + dx * u, y: rc.ay + dy * u, nx: -dy * side, ny: dx * side };
}
function pickRail(w, o, f) {
  let best = -1, bc = 1500;
  const spd = Math.hypot(o.vx, o.vy);
  w.rails.forEach((rc, i) => {
    if (rc.len < 700) return;
    const I = railInfo(rc, o.x, o.y);
    let dir = spd > 300 ? Math.sign(o.vx * I.tx + o.vy * I.ty) || 1 : (rc.len - I.u > I.u ? 1 : -1);
    if ((dir > 0 ? rc.len - I.u : I.u) < 650) dir = -dir;
    if ((dir > 0 ? rc.len - I.u : I.u) < 650) return;
    const cost = I.dist + (Math.hypot(f.x - I.px, f.y - I.py) < 500 ? 800 : 0);
    if (cost < bc) { bc = cost; best = i; o.ai.rdir = dir; o.ai.rside = I.side; }
  });
  return best;
}
// A pad that carries us away from the rival, that we reach first, and that doesn't fire us into a rift.
function pickEscapePad(w, o, f) {
  let best = -1, bc = 1e9;
  w.boosts.forEach((b, i) => {
    const ex = b.x - b.ux * b.len * 0.6, ey = b.y - b.uy * b.len * 0.6;
    const toE = Math.hypot(ex - o.x, ey - o.y), fE = Math.hypot(ex - f.x, ey - f.y);
    if (toE > 1900 || fE < toE * 0.85) return;
    const fb = Math.hypot(b.x - f.x, b.y - f.y) || 1;
    if (((b.x - f.x) * b.ux + (b.y - f.y) * b.uy) / fb < 0.2) return;
    const qx = b.x + b.ux * 900, qy = b.y + b.uy * 900;
    for (const r of w.rifts) if (Math.hypot(qx - r.mx, qy - r.my) < r.width / 2 + 420) return;
    const cost = toE - 0.35 * fE;
    if (cost < bc) { bc = cost; best = i; }
  });
  return best;
}

// Per-think tactic driver. Returns a target {x, y, direct} or null when the tactic is over.
function tacticTarget(w, o, f, ai, mode, spd, top, d, dx, dy) {
  const hx = spd > 1 ? o.vx / spd : 0, hy = spd > 1 ? o.vy / spd : 0, ahead = (hx * dx + hy * dy) / d;
  if (mode === 'rim') {
    // cut in once we're flying and the rival is in front of us, or they come close
    if (d < 650 || (spd > top * 1.06 && d < 1800 && ahead > 0.5) || (ahead > 0.85 && d < 1000)) return null;
    const F = rimFrame(w, o), s = rimParam(F, o.x, o.y);
    // short lead keeps the orb tight to the wall (skim range) and rounds corners close
    const near = Math.abs(o.x - clamp(o.x, F.x0, F.x1)) + Math.abs(o.y - clamp(o.y, F.y0, F.y1)) + Math.min(o.y - F.y0, F.x1 - o.x, F.y1 - o.y, o.x - F.x0);
    if (near > 250) { const p = rimPoint(w, F, s + ai.rimDir * (450 + spd * 0.2)); return { x: p.x, y: p.y, direct: false }; }
    // on the lane: aim far down this same wall (stick parallel = skim), turn only when the corner comes up
    const sm = ((s % F.P) + F.P) % F.P, edgeEnd = sm < F.W ? F.W : sm < F.W + F.H ? F.W + F.H : sm < 2 * F.W + F.H ? 2 * F.W + F.H : F.P;
    const rem = ai.rimDir > 0 ? edgeEnd - sm : sm - (edgeEnd - (edgeEnd === F.W || edgeEnd === 2 * F.W + F.H ? F.W : F.H));
    const turnAt = 120 + spd * 0.12;
    const p = rimPoint(w, F, s + ai.rimDir * (rem > turnAt ? Math.min(rem - 20, 700) : rem + 300));
    return { x: p.x, y: p.y, direct: true };
  }
  if (mode === 'grind') {
    const rc = w.rails[ai.rail];
    if (!rc) return null;
    const I = railInfo(rc, o.x, o.y);
    // charged: peel off at the rival; chased: turn on them right by the rail (Rail-Kick)
    if (o.grinding > 0 && spd > top * 1.1 && ahead > 0.3 && d < 1800) return null;
    if (d < 650 && ahead < -0.3 && I.dist < o.r + 80) return null;
    if (I.dist > 300) {
      const u = clamp(I.u + ai.rdir * Math.max(450, I.dist * 1.2), 0, rc.len), p = railAt(rc, u, ai.rside);
      return { x: p.x + p.nx * (o.r + 70), y: p.y + p.ny * (o.r + 70), direct: false };
    }
    if ((ai.rdir > 0 ? rc.len - I.u : I.u) < 120 + spd * 0.08) return null;   // end of the rail: launch
    // ride it: stick along the rail tangent, leaning into the rail to hold the grind
    const err = I.dist - o.r * 0.7, lean = o.grinding > 0 ? 0.35 : clamp(err / 180, -0.3, 0.8);
    const sx = I.tx * ai.rdir - I.nx * lean, sy = I.ty * ai.rdir - I.ny * lean;
    return { x: o.x + sx * 400, y: o.y + sy * 400, direct: true };
  }
  if (mode === 'escape') {
    const b = w.boosts[ai.pad];
    if (!b) return null;
    if (o.onPad === ai.pad && ai.padAt < 0) ai.padAt = w.t;
    if (ai.padAt >= 0) {
      if (w.t - ai.padAt > 0.4) return null;                 // boosted clear: whip back in
      return { x: o.x + b.ux * 1200, y: o.y + b.uy * 1200, direct: true };
    }
    const ex = b.x - b.ux * b.len * 0.6, ey = b.y - b.uy * b.len * 0.6;
    if ((o.x - ex) * b.ux + (o.y - ey) * b.uy < -40) return { x: b.x + b.ux * b.len * 0.3, y: b.y + b.uy * b.len * 0.3, direct: false };
    return { x: ex - b.ux * 260, y: ey - b.uy * 260, direct: false };   // loop round to the back of the pad
  }
  return null;
}

// Run the outside track in the direction we're already moving; from a standstill, toward the rival
// (or away from them when escaping).
function rimDirFor(w, o, f, away) {
  const F = rimFrame(w, o), s = rimParam(F, o.x, o.y), t = rimTangent(F, s), spd = Math.hypot(o.vx, o.vy);
  if (spd > 500) return (o.vx * t[0] + o.vy * t[1]) >= 0 ? 1 : -1;
  const sf = rimParam(F, f.x, f.y);
  let ds = ((sf - s) % F.P + F.P) % F.P;
  const fwd = ds < F.P / 2 ? 1 : -1;
  return away ? -fwd : fwd;
}

function aiThink(w, o, f, ai, P) {
  const A = w.arena, top = o.stats.topSpeed;
  const spd = Math.hypot(o.vx, o.vy);
  const dx = f.x - o.x, dy = f.y - o.y, d = Math.hypot(dx, dy) || 1;
  const low = o.integrity < CONFIG.bot.lowIntegrity;
  const eng = P.engageSpeed * (low ? 1.15 : 1);
  let mode = ai.mode;
  // Commit to an intercept if repeated detours have kept the bot out of contact.
  const chase = w.t - Math.max(o.lastHitAt,ai.roundStart) > 5;
  const tactic = mode === 'rim' || mode === 'grind' || mode === 'escape';
  let tt = null;
  if (tactic && !chase && w.t < ai.until) { tt = tacticTarget(w, o, f, ai, mode, spd, top, d, dx, dy); if (!tt) { mode = 'engage'; ai.until = 0; } }
  const held = !chase && w.t < ai.until && (mode === 'retreat' || mode === 'bank' || mode === 'dodge' || mode === 'loop' || (tactic && tt));
  if(chase) mode='engage';
  else if (!held) {
    const nr = aiNearestRoute(w, o);
    const roll = w.t >= ai.nextRoll, r = roll ? rngNext(w) : 1, T = P.tactic;
    if (o.lastRole === 'loser' && w.t - o.lastHitAt < 0.5) {
      // lost a hit: escape through a pad, run the outside track, lap a loop to rebuild speed, or back off
      const pad = w.boosts.length && r < ai.pref.escape * T ? pickEscapePad(w, o, f) : -1;
      if (pad >= 0) { mode = 'escape'; ai.pad = pad; ai.padAt = -1; ai.until = w.t + 2.6; }
      else if (r < (ai.pref.escape + ai.pref.rim) * T) { mode = 'rim'; ai.until = w.t + 2.8; ai.rimDir = rimDirFor(w, o, f, true); }
      else if (w.routes.length > 1 && nr.d < 900) { mode = 'loop'; ai.route = nr.i; ai.until = w.t + P.retreatTime + 0.6; }
      else { mode = 'retreat'; ai.until = w.t + P.retreatTime; }
      ai.nextRoll = w.t + 0.4;
    }
    else if (spd < top * (mode === 'build' || mode === 'loop' ? eng : eng * 0.8) && (d < 2000 || nr.d < 500)) {
      // build speed: grind a rail, skim the outside track, or ride the nearest loop
      let rail = -1;
      if (roll) ai.nextRoll = w.t + 1.2;
      if (w.rails.length && r < ai.pref.grind * T) rail = pickRail(w, o, f);
      if (rail >= 0) { mode = 'grind'; ai.rail = rail; ai.until = w.t + 3.6; }
      else if (r < (ai.pref.grind + ai.pref.rim) * T && d > 500) { mode = 'rim'; ai.until = w.t + 3.4; ai.rimDir = rimDirFor(w, o, f, false); }
      else { mode = 'build'; ai.route = nr.i; }
    }
    else if (roll && d > 1700 && r < ai.pref.rim * T * 0.5) {
      // long way round: take the outside track toward them and arrive with skim speed
      ai.nextRoll = w.t + 1.5;
      mode = 'rim'; ai.until = w.t + 3; ai.rimDir = rimDirFor(w, o, f, false);
    }
    else if (!low && d > 900 && rngNext(w) < P.bankChance) {
      const b = aiBankTarget(w, o, f);
      if (b && navClear(w, o.x, o.y, b.x, b.y, 10)) { mode = 'bank'; ai.bx = b.x; ai.by = b.y; ai.until = w.t + 1.1; } else mode = 'engage';
    } else mode = 'engage';
  }
  if (mode === 'engage' && P.dodge && !chase && d < 520) {   // a stalled bot stops dodging so the fight can't orbit forever
    const fN = -(f.vx * dx + f.vy * dy) / d, mN = (o.vx * dx + o.vy * dy) / d;
    if (fN > 600 && fN * f.stats.mass > P.dodgeRatio * Math.max(mN, 50) * o.stats.mass) {
      mode = 'dodge'; ai.until = w.t + 0.3;
      // dodge toward the side with more room (closer to arena center)
      const px = -dy / d, py = dx / d;
      const sideA = Math.hypot(o.x + px * 400 - A.cx, o.y + py * 400 - A.cy), sideB = Math.hypot(o.x - px * 400 - A.cx, o.y - py * 400 - A.cy);
      ai.side = sideA < sideB ? 1 : -1;
    }
  }
  let tx, ty, direct = false;
  if ((mode === 'rim' || mode === 'grind' || mode === 'escape') && !tt) tt = tacticTarget(w, o, f, ai, mode, spd, top, d, dx, dy);
  if ((mode === 'rim' || mode === 'grind' || mode === 'escape') && !tt) { mode = 'engage'; ai.until = 0; }
  if (tt) { tx = tt.x; ty = tt.y; direct = tt.direct; }
  else if (mode === 'engage') {
    // When the opponent is grinding a rail, lead further ahead to intercept the rail exit instead of tailgating.
    const railLead = (f.grinding > 0 && d > 260) ? 1.15 : 0.9;
    const t = clamp(d / Math.max(spd, top * 0.6), 0, railLead);
    tx = f.x + f.vx * t * P.lead; ty = f.y + f.vy * t * P.lead;
  } else if (mode === 'build' || mode === 'loop') {
    const rt = w.routes[ai.route >= 0 && ai.route < w.routes.length ? ai.route : 0];
    const dir = w.routes.length > 1 ? 1 : ai.spin;             // circuit loops all run clockwise (boost pads)
    const pt = aiRoutePoint(w, o, rt, dir);
    tx = pt.x; ty = pt.y;
    if (d < 450 && mode === 'build') { tx += -dx / d * 600; ty += -dy / d * 600; }
  } else if (mode === 'retreat') {
    tx = o.x - dx / d * 1000 + (A.cx - o.x) * 0.5; ty = o.y - dy / d * 1000 + (A.cy - o.y) * 0.5;
  } else if (mode === 'bank') {
    tx = ai.bx; ty = ai.by;
    if (Math.hypot(tx - o.x, ty - o.y) < 260) { mode = 'engage'; ai.until = 0; tx = f.x; ty = f.y; }
  } else { // dodge
    tx = o.x - dy / d * ai.side * 600; ty = o.y + dx / d * ai.side * 600;
  }
  // Route variety: when chasing from range, detour through a boost pad that points roughly
  // where we're going (costs a little distance, arrives much faster).
  if (!chase && mode === 'engage' && d > 800 && w.boosts.length && !tt) {
    if (ai.via >= 0 && (o.onPad === ai.via || w.t > ai.viaUntil)) ai.via = -1;
    if (ai.via < 0) {
      let best = -1, bestCost = 520 * P.engageSpeed;
      const direct = Math.hypot(tx - o.x, ty - o.y);
      w.boosts.forEach((b, i) => {
        const ex = b.x - b.ux * b.len * 0.6, ey = b.y - b.uy * b.len * 0.6;
        const toE = Math.hypot(ex - o.x, ey - o.y), eT = Math.hypot(tx - ex, ty - ey) || 1;
        if (toE < 160) return;
        if (((tx - ex) * b.ux + (ty - ey) * b.uy) / eT < 0.55) return;        // pad must point toward the target
        if (((ex - o.x) * b.ux + (ey - o.y) * b.uy) / toE < 0.2) return;      // and be entered from behind
        const cost = toE + eT - direct;
        if (cost < bestCost) { bestCost = cost; best = i; }
      });
      if (best >= 0) { ai.via = best; ai.viaUntil = w.t + 2.2; }
    }
    if (ai.via >= 0) { const b = w.boosts[ai.via]; tx = b.x - b.ux * b.len * 0.25; ty = b.y - b.uy * b.len * 0.25; }
  } else ai.via = -1;
  tx = clamp(tx, 60, A.w - 60); ty = clamp(ty, 60, A.h - 60);
  if(mode==='engage'&&!tt&&w.gates.length && o.portalLock<=0){
    let best=d-1100,target=null;
    for(const g of w.gates){
      const cost=Math.hypot(g.x-o.x,g.y-o.y)+Math.hypot(f.x-g.other.x,f.y-g.other.y);
      if(cost<best){best=cost;target=g}
    }
    if(target){tx=target.x;ty=target.y;ai.via=-1}
  }
  if (mode !== 'dodge' && !direct) { const s = aiSteer(w, o, ai, tx, ty, low); tx = s.x; ty = s.y; }
  ai.tx = tx; ai.ty = ty;
  let ax = tx - o.x, ay = ty - o.y;
  const al = Math.hypot(ax, ay) || 1;
  const ang = Math.atan2(ay / al, ax / al) + (rngNext(w) - 0.5) * 2 * P.noise;
  ai.dx = Math.cos(ang); ai.dy = Math.sin(ang); ai.mag = P.mag; ai.mode = mode;
}


function aiAvoidRifts(w, o, ai) {
  const spd = Math.hypot(o.vx, o.vy);
  if (spd < 150) return;
  const low = o.integrity < CONFIG.bot.lowIntegrity;
  const tau = low ? CONFIG.bot.riftAvoidLow : CONFIG.bot.riftAvoid;
  const margin = low ? 170 : 90;
  for (const r of w.rifts) {
    const horiz = r.side === 'top' || r.side === 'bottom';
    const wallC = r.side === 'top' ? 0 : r.side === 'bottom' ? w.arena.h : r.side === 'left' ? 0 : w.arena.w;
    const pos = horiz ? o.y : o.x, vel = horiz ? o.vy : o.vx;
    if (Math.abs(vel) < 60) continue;
    const s = (wallC - pos) / vel;
    if (s < 0 || s > tau) continue;
    const along = horiz ? o.x + o.vx * s : o.y + o.vy * s;
    if (along < r.p0 - margin || along > r.p1 + margin) continue;
    const alongNow = horiz ? o.x : o.y, mid = (r.p0 + r.p1) / 2;
    const sg = alongNow >= mid ? 1 : -1;
    const tx = horiz ? sg : 0, ty = horiz ? 0 : sg;
    const k = 2.2 * (1 - s / tau + 0.3);
    let nx = ai.dx + (r.ix * 1.0 + tx * 0.9) * k, ny = ai.dy + (r.iy * 1.0 + ty * 0.9) * k;
    const nl = Math.hypot(nx, ny) || 1;
    ai.dx = nx / nl; ai.dy = ny / nl;
  }
}

export function aiInput(w, o, out, dt) {
  const ai = o.ai, f = w.orbs[1 - o.id];
  if (w.phase === 'countdown' || w.phase === 'menu' || !f.alive || !o.alive) { out.x = 0; out.y = 0; out.mag = 0; return; }
  if (ai.styleAt !== ai.roundStart) rollStyle(w, ai);
  ai.timer -= dt;
  if (ai.timer <= 0) { const P = CONFIG.bot[ai.diff]; ai.timer = P.interval * (0.8 + 0.4 * rngNext(w)); aiThink(w, o, f, ai, P); }
  const keepX = ai.dx, keepY = ai.dy;
  aiAvoidRifts(w, o, ai);
  out.x = ai.dx; out.y = ai.dy; out.mag = ai.mag;
  ai.dx = keepX; ai.dy = keepY;       // avoidance is re-applied every step, never accumulated
  // Rebound Return: decide once per hit whether to whip straight back at the opponent
  if (ai.rbHit !== o.lastHitAt) { ai.rbHit = o.lastHitAt; ai.rbGo = rngNext(w) < CONFIG.bot[ai.diff].reboundChance; }
  out.noRush = !ai.rbGo || o.integrity <= 8;     // a bot that decided not to rush must not trigger it by accident
  if (ai.rbGo && o.rebound > 0 && !o.armed && o.integrity > 8) {
    const dx = f.x - o.x, dy = f.y - o.y, d = Math.hypot(dx, dy) || 1;
    out.x = dx / d; out.y = dy / d; out.mag = 1;
  }
}
