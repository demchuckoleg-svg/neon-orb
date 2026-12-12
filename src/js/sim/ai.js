import { CONFIG } from '../config.js';
import { clamp, rngNext } from '../math.js';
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

function aiThink(w, o, f, ai, P) {
  const A = w.arena, top = o.stats.topSpeed;
  const spd = Math.hypot(o.vx, o.vy);
  const dx = f.x - o.x, dy = f.y - o.y, d = Math.hypot(dx, dy) || 1;
  const low = o.integrity < CONFIG.bot.lowIntegrity;
  const eng = P.engageSpeed * (low ? 1.15 : 1);
  let mode = ai.mode;
  // Commit to an intercept if repeated detours have kept the bot out of contact.
  const chase = w.t - Math.max(o.lastHitAt,ai.roundStart) > 5;
  const held = !chase && w.t < ai.until && (mode === 'retreat' || mode === 'bank' || mode === 'dodge' || mode === 'loop');
  if(chase) mode='engage';
  else if (!held) {
    const nr = aiNearestRoute(w, o);
    if (o.lastRole === 'loser' && w.t - o.lastHitAt < 0.5) {
      // lost a hit: on maps with loops, run a lap to rebuild speed; otherwise back off
      if (w.routes.length > 1 && nr.d < 900) { mode = 'loop'; ai.route = nr.i; ai.until = w.t + P.retreatTime + 0.6; }
      else { mode = 'retreat'; ai.until = w.t + P.retreatTime; }
    }
    else if (spd < top * (mode === 'build' || mode === 'loop' ? eng : eng * 0.8) && (d < 2000 || nr.d < 500)) {
      // build speed: ride the nearest loop (its rails and boost pads do the work)
      mode = 'build'; ai.route = nr.i;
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
  let tx, ty;
  if (mode === 'engage') {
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
  if (!chase && mode === 'engage' && d > 800 && w.boosts.length) {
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
  if(mode==='engage'&&w.gates.length && o.portalLock<=0){
    let best=d-1100,target=null;
    for(const g of w.gates){
      const cost=Math.hypot(g.x-o.x,g.y-o.y)+Math.hypot(f.x-g.other.x,f.y-g.other.y);
      if(cost<best){best=cost;target=g}
    }
    if(target){tx=target.x;ty=target.y;ai.via=-1}
  }
  if (mode !== 'dodge') { const s = aiSteer(w, o, ai, tx, ty, low); tx = s.x; ty = s.y; }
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
