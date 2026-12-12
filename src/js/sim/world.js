import { CONFIG } from '../config.js';
import { DEG, rngNext } from '../math.js';
import { addNexusObjects } from './track.js';
import { buildNav } from './nav.js';
import { addPoint, addSegment, createOrb, placeOrbs } from './orbs.js';

export function createWorld(mode, difficulty, mapId) {
  if (!CONFIG.maps[mapId]) mapId = 'xl';
  const A = CONFIG.maps[mapId], W = A.w, H = A.h, cx = W / 2, cy = H / 2;
  const sx = W / A.refW, sy = H / A.refH, s = Math.min(sx, sy);
  const w = {
    t: 0, tick: 0, rng: CONFIG.sim.seed | 0, mode, difficulty, mapId, map: A,
    phase: 'menu', phaseTimer: 0, timeScale: 1, hitStop: 0, goTimer: 0,
    round: 0, scores: [0, 0], matchWinner: -1, ko: null, lastOrbHitT: -99,
    events: [], arena: { w: W, h: H, cx, cy },
    orbs: [], pillars: [], monoliths: [], rifts: [], walls: [], statics: [],
    rails: [], boosts: [], bumpers: [], routes: [], nav: null
  };

  // ---- Rails (grindable). Arcs become chains of short segments + joint points, so the
  // existing swept capsule collision covers them exactly (no tunneling on curves).
  for (const [dx, dy, R, a0, a1] of A.railArcs) {
    const rc = { type: 'arc', x: cx + dx * sx, y: cy + dy * sy, R: R * s, a0: a0 * DEG, a1: a1 * DEG, flash: 0, hitU: 0 };
    rc.len = rc.R * (rc.a1 - rc.a0);
    const n = Math.max(4, Math.ceil(rc.len / 60));
    let px = rc.x + Math.cos(rc.a0) * rc.R, py = rc.y + Math.sin(rc.a0) * rc.R;
    addPoint(w, px, py, 0, 'rail', rc);
    for (let i = 1; i <= n; i++) {
      const a = rc.a0 + (rc.a1 - rc.a0) * i / n, qx = rc.x + Math.cos(a) * rc.R, qy = rc.y + Math.sin(a) * rc.R;
      addSegment(w, px, py, qx, qy, 'rail', rc);
      addPoint(w, qx, qy, 0, 'rail', rc);
      px = qx; py = qy;
    }
    w.rails.push(rc);
  }
  for (const [ax, ay, bx, by] of A.railLines) {
    const x0 = cx + ax * sx, y0 = cy + ay * sy, x1 = cx + bx * sx, y1 = cy + by * sy;
    const rc = { type: 'line', ax: x0, ay: y0, bx: x1, by: y1, len: Math.hypot(x1 - x0, y1 - y0), flash: 0, hitU: 0 };
    addSegment(w, x0, y0, x1, y1, 'rail', rc);
    addPoint(w, x0, y0, 0, 'rail', rc); addPoint(w, x1, y1, 0, 'rail', rc);
    w.rails.push(rc);
  }
  for (const [dx, dy, len, wid, dir] of A.boosts) {
    const a = dir * DEG;
    w.boosts.push({ x: cx + dx * sx, y: cy + dy * sy, len: len * s, wid: wid * s, ux: Math.cos(a), uy: Math.sin(a), flash: 0 });
  }
  for (const [dx, dy, r] of A.bumpers) {
    const b = { x: cx + dx * sx, y: cy + dy * sy, r: r * s, flash: 0 };
    w.bumpers.push(b);
    addPoint(w, b.x, b.y, b.r, 'bumper', b);
  }
  if (A.routes === 'ellipse') {
    const R = Math.min(W, H) * 0.36;
    w.routes.push({ x: cx, y: cy, rx: R * 1.35, ry: R });
  } else for (const [dx, dy, R] of A.routes) w.routes.push({ x: cx + dx * sx, y: cy + dy * sy, rx: R * s, ry: R * s });

  for (const [dx, dy, r] of A.pillars) {
    const p = { x: cx + dx * sx, y: cy + dy * sy, r: r * s, flash: 0 };
    w.pillars.push(p);
    addPoint(w, p.x, p.y, p.r, 'pillar', p);
  }
  for (const [dx, dy, mw, mh, ang] of A.monoliths) {
    const m = { x: cx + dx * sx, y: cy + dy * sy, w: mw * s, h: mh * s, angle: ang, flash: 0 };
    w.monoliths.push(m);
    const c = Math.cos(ang), sn = Math.sin(ang), hw = m.w / 2, hh = m.h / 2;
    const pts = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([lx, ly]) => [m.x + lx * c - ly * sn, m.y + lx * sn + ly * c]);
    for (let i = 0; i < 4; i++) {
      const a = pts[i], b = pts[(i + 1) % 4];
      addSegment(w, a[0], a[1], b[0], b[1], 'mono', m);
      addPoint(w, a[0], a[1], 0, 'mono', m);
    }
  }

  // Perimeter: solid wall segments with Void Rift gaps
  const sides = {
    top:    { len: W, pt: p => [p, 0], inward: [0, 1] },
    right:  { len: H, pt: p => [W, p], inward: [-1, 0] },
    bottom: { len: W, pt: p => [p, H], inward: [0, -1] },
    left:   { len: H, pt: p => [0, p], inward: [1, 0] }
  };
  for (const side of ['top', 'right', 'bottom', 'left']) {
    const sd = sides[side];
    const gaps = A.rifts.filter(r => r.side === side)
      .map(r => [r.at * sd.len - r.width / 2, r.at * sd.len + r.width / 2]).sort((a, b) => a[0] - b[0]);
    let p = 0;
    const addWall = (p0, p1) => {
      const a = sd.pt(p0), b = sd.pt(p1);
      const seg = addSegment(w, a[0], a[1], b[0], b[1], 'wall', null);
      seg.ref = seg; seg.flash = 0; w.walls.push(seg);
    };
    for (const g of gaps) {
      if (g[0] > p) addWall(p, g[0]);
      p = g[1];
      for (const q of g) { const pp = sd.pt(q); const pt = addPoint(w, pp[0], pp[1], 0, 'wall', null); pt.ref = null; }
      const m0 = sd.pt(g[0]), m1 = sd.pt(g[1]), d = A.riftDepth;
      const ix = sd.inward[0], iy = sd.inward[1];
      w.rifts.push({
        side, p0: g[0], p1: g[1], width: g[1] - g[0], depth: d,
        mx: (m0[0] + m1[0]) / 2, my: (m0[1] + m1[1]) / 2, ix, iy,
        x0: Math.min(m0[0], m1[0], m0[0] - ix * d, m1[0] - ix * d), y0: Math.min(m0[1], m1[1], m0[1] - iy * d, m1[1] - iy * d),
        x1: Math.max(m0[0], m1[0], m0[0] - ix * d, m1[0] - ix * d), y1: Math.max(m0[1], m1[1], m0[1] - iy * d, m1[1] - iy * d)
      });
    }
    if (p < sd.len) addWall(p, sd.len);
  }

  for (let i = 0; i < 2; i++) w.orbs.push(createOrb(i));
  // difficulty is one level ('easy'/'hard') or, for Bot vs Bot, one per orb ('easy-hard').
  const diffs = String(difficulty).split('-');
  w.diffs = [diffs[0], diffs[1] || diffs[0]];
  if (mode === 'bot') w.orbs[1].ai = makeAI(w, w.diffs[1]);
  if (mode === 'watch') { w.orbs[0].ai = makeAI(w, w.diffs[0]); w.orbs[1].ai = makeAI(w, w.diffs[1]); }
  addNexusObjects(w);
  w.skimFaces=w.statics.filter(s=>s.t===0 && (s.kind==='wall'||s.kind==='rail'||s.kind==='mono'));
  w.nav = mode!=='2p'?buildNav(w):null;     // the tutorial's sparring bot needs it too
  placeOrbs(w);
  return w;
}

export function makeAI(w, diff) {
  return { diff: CONFIG.bot[diff] ? diff : 'easy', mode: 'build', timer: 0, until: 0, dx: -1, dy: 0, mag: 0, tx: 0, ty: 0, side: 1, spin: rngNext(w) < 0.5 ? -1 : 1,
    path: [], pathI: 0, pathT: -99, pathGX: -1, pathGY: -1, route: -1, via: -1, viaUntil: 0, bx: 0, by: 0, rbHit: -1, rbGo: false, roundStart: 0,
    style: 'brawler', styleAt: null, pref: { rim: 0, grind: 0, escape: 0 }, nextRoll: 0, rimDir: 1, rail: -1, rdir: 1, rside: 1, pad: -1, padAt: -1 };
}
// Single-player modes: orb 0 is the human and orb 1 is a bot (or the tutorial dummy).
// Every other mode (local 2P, Bot vs Bot) treats both orbs as equals for camera and effects.
export function solo(w) { return w.mode === 'bot' || w.mode === 'tutorial'; }
