import { CONFIG } from '../config.js';
import { TAU, clamp } from '../math.js';
import { solo } from '../sim/world.js';
import { railU } from '../sim/surfaces.js';
import { world } from '../state.js';
import { RP, RT } from './core.js';
import { QL, QP } from './quality.js';
import { FlashGate, Settings } from './settings.js';
import { isSaturatedRed, orbColor } from './colors.js';
import { FxDbg, IF, OS, PK_DOT, PK_EMBER, PK_SHARD, PK_SPARK, Pool, RING_CIRCLE, RING_CRESCENT, RING_SPLIT, RiftFx, TRN, makePool, makeTrail, pal, spray, takeSlot, trailPush } from './particles.js';
import { Cam, CamFx, PostFx } from './camera.js';
import { updateSpeedLines } from './speed.js';
import { railPoint } from './arena.js';
import { Flares } from './tech.js';
import { Comet } from './comet.js';

// A Rush strike: starburst + sparkle, crystal shards and a red-orange spark spray, like a comet hit.
function rushStrike(x, y, chain, who, nx, ny) {
  const M = QL.sparkMul, c = orbColor(who), s = 95 + 22 * Math.min(chain, 3);
  Comet.burst(x, y, s, c, 0, 0.42);
  spray(PK_SHARD, x, y, Math.round(9 * M) + 3, nx, ny, 1.6, 300, 1100, 0.25, 0.55, 7, '#d8ecff', 3);
  spray(PK_SPARK, x, y, Math.round(18 * M) + 4, 1, 0, Math.PI, 400, 1500, 0.2, 0.5, 2.2, '#ff5a3c', 2.4);
  spray(PK_SPARK, x, y, Math.round(12 * M) + 3, nx, ny, 0.9, 500, 1700, 0.15, 0.4, 2, '#ffc27a', 2.6);
}

function chainFx(F, x, y, chain, who) {
  const K = CONFIG.colors, n = Math.min(chain + 1, 5);
  for (let i = 0; i < n; i++) {
    F.spawnRing(x, y, 12 + i * 6, 150 + 55 * (i + 1), i % 2 ? '#ffffff' : K.chain, Math.max(3, 8 - i * 1.2), 0.28 + i * 0.05, { delay: i * 0.04 });
  }
  Flares.add(x, y, 70 + 18 * n, K.chain, 0.45);
  PostFx.glitch(0.35 + 0.15 * Math.min(n, 4));
  F.addTrauma(0.1 * Math.min(n, 4)); F.punch = Math.max(F.punch, 0.02 + 0.01 * n);
  // combo counter: "2 HIT", "3 HIT", ... in gold, growing with the chain; "!" on the combo's last possible hit
  const z = RT.z || 0.4, hits = chain + 1, last = chain >= CONFIG.combat.reboundMaxChain;
  F.spawnText(x, y - 110 / z, last ? `${hits} HIT!` : `${hits} HIT`, K.chain, 26 + 7 * Math.min(chain, 4), { stroke: '#2a1600', glow: K.chain, life: 0.9 });
}

export const Fx = {
  particles: Pool, trails: [makeTrail(), makeTrail()], shake: 0,
  rings: makePool(40, { x: 0, y: 0, r0: 0, r1: 0, life: 0, max: 1, delay: 0, width: 4, color: '#fff', color2: '#fff', nx: 1, ny: 0, kind: 0 }),
  texts: makePool(18, { x: 0, y: 0, text: '', fill: '#fff', stroke: '#000', size: 16, life: 0, max: 1, glow: '' }),
  ghosts: makePool(6, { x: 0, y: 0, vx: 0, vy: 0, r: 28, ang: 0, color: '#fff', life: 0, max: 1, kind: 0, travel: 0, hx: 1, hy: 0 }),
  ripples: makePool(16, { kind: 0, ref: null, u: 0, life: 0, max: 1, color: '#fff' }),
  blooms: makePool(6, { x: 0, y: 0, r1: 100, life: 0, max: 1, color: '#fff', core: false }),
  beams: makePool(3, { x: 0, y: 0, ix: 0, iy: 1, w: 300, life: 0, max: 1, color: '#fff' }),
  flashes: makePool(4, { color: '#fff', alpha: 0, life: 0, max: 1 }),
  trauma: 0, kx: 0, ky: 0, punch: 0, ft: 0, rt: 0,

  clear() {
    Pool.n = 0; Pool.cursor = 0;
    for (const P of [this.rings, this.texts, this.ghosts, this.ripples, this.blooms, this.beams, this.flashes]) for (const p of P) p.on = false;
    for (const tr of this.trails) { tr.n = 0; tr.head = 0; tr.snapUntil = -1; tr.brk = false; }
    this.trauma = 0; this.kx = this.ky = 0; this.punch = 0; this.shake = 0;
    IF.on = false; Comet.clear();
    for (const r of RiftFx) { r.flare = 0; }
    for (const s of OS) { s.win = 0; s.hudShown = s.hudGhost = 100; s.hudHold = 0; s.hudHit = 0; }
  },
  // Trauma-based shake: offset = maxShake * trauma^2. `addShake(m)` kept for the v7 API (m ~ px).
  addTrauma(t) { this.trauma = Math.min(1, this.trauma + t); },
  addShake(mag) { this.addTrauma(mag / 26); },
  kick(nx, ny, px) { const k = Settings.reduceFlash ? 0.3 : 1; this.kx += nx * px * k*.55; this.ky += ny * px * k*.55; },
  spawnParticles(x, y, count, color, speedMin, speedMax, sizeMin = 2, sizeMax = 5) {
    spray(PK_DOT, x, y, Math.round(count * QL.sparkMul), 1, 0, Math.PI, speedMin, speedMax, 0.25, 0.6, (sizeMin + sizeMax) / 2, color, 4);
  },
  spawnRing(x, y, startR, endR, color, width = 4, life = 0.28, opt) {
    const r = takeSlot(this.rings);
    r.on = true; r.x = x; r.y = y; r.r0 = startR; r.r1 = endR; r.color = color; r.width = width; r.life = r.max = life;
    r.delay = (opt && opt.delay) || 0; r.kind = (opt && opt.kind) || RING_CIRCLE;
    r.nx = (opt && opt.nx) || 1; r.ny = (opt && opt.ny) || 0; r.color2 = (opt && opt.color2) || color;
    return r;
  },
  spawnText(x, y, text, color, sizePx = 18, opt) {
    const t = takeSlot(this.texts);
    t.on = true; t.x = x; t.y = y; t.text = text; t.fill = color; t.size = sizePx;
    t.stroke = (opt && opt.stroke) || 'rgba(4,6,12,0.9)'; t.glow = (opt && opt.glow) || '';
    t.life = t.max = (opt && opt.life) || 0.85;
    return t;
  },
  // Full-screen flash: gated to <=3/s, never saturated red, skipped when "Reduce flashes" is on.
  flash(color, alpha, life) {
    if (Settings.reduceFlash) return false;
    if (isSaturatedRed(color)) color = '#ffffff';
    alpha = Math.min(alpha, 0.6);
    if (alpha >= 0.1 && !FlashGate.take()) return false;
    const f = takeSlot(this.flashes);
    f.on = true; f.color = color; f.alpha = alpha; f.life = f.max = life;
    return true;
  },
  bloom(x, y, r1, color, life, core) {
    const b = takeSlot(this.blooms);
    b.on = true; b.x = x; b.y = y; b.r1 = r1; b.color = color; b.life = b.max = life; b.core = !!core;
  },
  ripple(kind, ref, u, color, life) {
    const r = takeSlot(this.ripples);
    r.on = true; r.kind = kind; r.ref = ref; r.u = u; r.color = color; r.life = r.max = life;
  },
  ghost(kind, x, y, r, ang, color, life, vx, vy, travel, hx, hy) {
    const g = takeSlot(this.ghosts);
    g.on = true; g.kind = kind; g.x = x; g.y = y; g.r = r; g.ang = ang; g.color = color; g.life = g.max = life;
    g.vx = vx || 0; g.vy = vy || 0; g.travel = travel || 0; g.hx = hx || 0; g.hy = hy || 0;
  },
  impactFrame(kind,x,y,I,loser,nx=1,ny=0){
    if(Settings.reduceFlash||!FlashGate.take())return false;
    const n=kind===1?26:QL===QP.low?10:16;
    Object.assign(IF,{on:true,t:0,kind,wx:x,wy:y,loser,nx,ny,n,strength:I,dur:kind===1 ? .235:.105+.064*I,fresh:true});
    for(let i=0;i<n;i++){
      IF.ang[i]=kind===2?(i/n-.5)*2.42:(i+.3)*TAU/n;
      IF.wid[i]=.11+.39*((i*23%37)/37);
      IF.inner[i]=.18+.8*((i*17%31)/31);
    }
    return true;
  },

  consume(events) { for (let i = 0; i < events.length; i++) this.onEvent(events[i]); },

  onEvent(e) {
    const I = e.intensity || 0, w = world, K = CONFIG.colors, M = QL.sparkMul;
    switch (e.type) {
      case 'warp':
        this.spawnRing(e.x,e.y,65,280,e.color,7,.38);
        this.trails[e.a].n=0;
        if(!e.a||!solo(w)){CamFx.focus=0;Cam.snap()}
        break;
      case 'break':
        this.spawnRing(e.x,e.y,24,175,'#ff815e',6,.24);
        spray(PK_SHARD,e.x,e.y,12,e.nx,e.ny,1.3,280,1030,.22,.52,8,'#ff7852',3);
        break;
      case 'clash': {
        const cA = orbColor(e.a), cB = orbColor(e.b), tx = -e.ny, ty = e.nx;
        const n = Math.round((14 + 40 * I) * M);
        // symmetric spark burst: both jets along the tangent, each side half A-colored, half B-colored
        spray(PK_SPARK, e.x, e.y, n, tx, ty, 0.5, 500, 900 + 1900 * I, 0.16, 0.42, 2.4, '#ffffff', 3.2);
        spray(PK_SPARK, e.x, e.y, n, -tx, -ty, 0.5, 500, 900 + 1900 * I, 0.16, 0.42, 2.4, '#ffffff', 3.2);
        spray(PK_SPARK, e.x, e.y, Math.round(n * 0.6), tx, ty, 0.8, 400, 700 + 1400 * I, 0.14, 0.36, 2.2, cA, 3.2);
        spray(PK_SPARK, e.x, e.y, Math.round(n * 0.6), -tx, -ty, 0.8, 400, 700 + 1400 * I, 0.14, 0.36, 2.2, cB, 3.2);
        spray(PK_SPARK, e.x, e.y, Math.round(10 * M), 1, 0, Math.PI, 300, 900, 0.12, 0.24, 1.6, '#ffffff', 3);
        // double shockwave: white circle, then a split ring (A half / B half) = "equal trade"
        this.spawnRing(e.x, e.y, 12, 120 + 260 * I, '#ffffff', 7, 0.26);
        this.spawnRing(e.x, e.y, 10, 90 + 200 * I, cA, 5, 0.38, { kind: RING_SPLIT, color2: cB, nx: e.nx, ny: e.ny, delay: 0.06 });
        this.bloom(e.x, e.y, 90 + 140 * I, '#ffffff', 0.16, true);
        Flares.add(e.x, e.y, 46 + 50 * I, '#bff6ff', 0.32 + 0.2 * I);
        if (I > 0.55) PostFx.glitch(0.35 + 0.4 * I);
        { const ch = Math.max(e.chainA || 0, e.chainB || 0), who = (e.chainA || 0) >= (e.chainB || 0) ? e.a : e.b; if (ch > 0) { chainFx(this, e.x, e.y, ch, who); rushStrike(e.x, e.y, ch, who, who === e.a ? e.nx : -e.nx, who === e.a ? e.ny : -e.ny); } }
        if (I >= 0.22) this.impactFrame(0, e.x, e.y, I, -1,e.nx,e.ny);
        if (!solo(w) || e.a === 0 || e.b === 0) { CamFx.focus = Math.max(CamFx.focus, 0.4 + 0.6 * I); CamFx.fx = e.x; CamFx.fy = e.y; }
        if (I > 0.35) PostFx.zoomBlur(0.2 + 0.5 * I, e.x, e.y);
        PostFx.shock(0.25 + 0.4 * I, e.nx, e.ny);
        const z = RT.z || 0.4;
        const A = w.orbs[e.a], B = w.orbs[e.b];
        const off = 54 / z;
        this.spawnText(A.x - e.nx * off, A.y - e.ny * off + 16 / z, `-${Math.round(e.dmgA)}%`, '#ffffff', 19, { stroke: cA, life: 0.8 });
        this.spawnText(B.x + e.nx * off, B.y + e.ny * off + 16 / z, `-${Math.round(e.dmgB)}%`, '#ffffff', 19, { stroke: cB, life: 0.8 });
        this.addTrauma(0.22 + 0.45 * I); this.punch = Math.max(this.punch, 0.025 + 0.05 * I);
        break;
      }
      case 'dominantHit': {
        const cD = orbColor(e.a), cL = orbColor(e.b), tx = -e.ny, ty = e.nx;
        const n = Math.round((18 + 44 * I) * M);
        // Beyblade spray: two jets along the tangent, raked forward toward the loser
        const f = 0.45;
        spray(PK_SPARK, e.x, e.y, n, tx + e.nx * f, ty + e.ny * f, 0.32, 700, 1100 + 2200 * I, 0.14, 0.4, 2.6, '#ffffff', 3.4);
        spray(PK_SPARK, e.x, e.y, n, -tx + e.nx * f, -ty + e.ny * f, 0.32, 700, 1100 + 2200 * I, 0.14, 0.4, 2.6, '#ffffff', 3.4);
        spray(PK_SPARK, e.x, e.y, Math.round(n * 0.7), tx + e.nx * f, ty + e.ny * f, 0.5, 500, 900 + 1700 * I, 0.12, 0.34, 2.2, cD, 3.4);
        spray(PK_SPARK, e.x, e.y, Math.round(n * 0.7), -tx + e.nx * f, -ty + e.ny * f, 0.5, 500, 900 + 1700 * I, 0.12, 0.34, 2.2, cD, 3.4);
        spray(PK_DOT, e.x, e.y, Math.round(8 * M), e.nx, e.ny, 0.7, 200, 700, 0.2, 0.4, 3, cL, 4);
        // directional shockwave biased toward the loser
        this.spawnRing(e.x, e.y, 14, 140 + 240 * I, '#ffffff', 7, 0.28, { kind: RING_CRESCENT, nx: e.nx, ny: e.ny });
        this.spawnRing(e.x, e.y, 10, 100 + 180 * I, cD, 5, 0.34, { kind: RING_CRESCENT, nx: e.nx, ny: e.ny, delay: 0.04 });
        this.bloom(e.x, e.y, 70 + 110 * I, '#ffffff', 0.13, true);
        Flares.add(e.x, e.y, 40 + 50 * I, cD, 0.28 + 0.2 * I);
        if (e.chain > 0) { chainFx(this, e.x, e.y, e.chain, e.a); rushStrike(e.x, e.y, e.chain, e.a, e.nx, e.ny); }
        else if (I > 0.6) PostFx.glitch(0.3 * I);
        // damage pops: loser big (white, loser-colored outline), winner small chip in its own color
        const L = w.orbs[e.b], D = w.orbs[e.a], z = RT.z || 0.4;
        this.spawnText(L.x, L.y - 64 / z, `-${Math.round(e.dmgLoser)}%`, '#ffffff', 24 + e.dmgLoser * 0.55, { stroke: cL, glow: cL, life: 0.95 });
        OS[e.a].win = 1;
        if (!solo(w) || e.a === 0 || e.b === 0) { CamFx.focus = Math.max(CamFx.focus, 0.3 + 0.6 * I); CamFx.fx = e.x; CamFx.fy = e.y; }
        if (I >= 0.4) this.impactFrame(2, e.x, e.y, I, e.b, e.nx, e.ny);
        PostFx.shock(0.3 + 0.5 * I, e.nx, e.ny);
        if (I > 0.5) PostFx.zoomBlur(0.35 * I, e.x, e.y);
        this.addTrauma(0.18 + 0.42 * I); this.kick(e.nx, e.ny, 6 + 16 * I); this.punch = Math.max(this.punch, 0.015 + 0.03 * I);
        break;
      }
      case 'graze': {
        const tx = -e.ny, ty = e.nx, n = Math.round((5 + 7 * I) * M) + 2;
        spray(PK_SPARK, e.x, e.y, n, tx, ty, 0.25, 350, 900, 0.08, 0.18, 1.2, '#dff8ff', 4);
        spray(PK_SPARK, e.x, e.y, n, -tx, -ty, 0.25, 350, 900, 0.08, 0.18, 1.2, '#dff8ff', 4);
        this.addTrauma(0.05 + 0.08 * I);
        break;
      }
      case 'wallHit': case 'pillarHit': case 'monolithHit': {
        const oc = e.type === 'wallHit' ? K.wall : e.type === 'pillarHit' ? K.pillar : K.monolith;
        const tx = -e.ny, ty = e.nx, n = Math.round((5 + 20 * I) * M) + 1;
        spray(PK_SPARK, e.x, e.y, n, tx + e.nx * 0.5, ty + e.ny * 0.5, 0.35, 300, 600 + 1500 * I, 0.1, 0.3, 2, '#ffffff', 3.6);
        spray(PK_SPARK, e.x, e.y, n, -tx + e.nx * 0.5, -ty + e.ny * 0.5, 0.35, 300, 600 + 1500 * I, 0.1, 0.3, 2, oc, 3.6);
        this.spawnRing(e.x, e.y, 10, 50 + 120 * I, oc, 4, 0.24, { kind: RING_CRESCENT, nx: e.nx, ny: e.ny });
        if (e.type === 'wallHit') {
          let best = null, bd = 1e9, bu = 0;
          for (const s of w.walls) {
            const u = clamp((e.x - s.ax) * s.dx + (e.y - s.ay) * s.dy, 0, s.len);
            const d = Math.hypot(s.ax + s.dx * u - e.x, s.ay + s.dy * u - e.y);
            if (d < bd) { bd = d; best = s; bu = u; }
          }
          if (best) this.ripple(0, best, bu, oc, 0.5);
        } else if (e.type === 'pillarHit') {
          let best = null, bd = 1e9;
          for (const p of w.pillars) { const d = Math.hypot(p.x - e.x, p.y - e.y) - p.r; if (d < bd) { bd = d; best = p; } }
          if (best) this.ripple(1, best, Math.atan2(e.y - best.y, e.x - best.x), oc, 0.45);
        } else {
          let best = null, bd = 1e9;
          for (const m of w.monoliths) { const d = Math.hypot(m.x - e.x, m.y - e.y); if (d < bd) { bd = d; best = m; } }
          if (best) this.ripple(2, best, (e.x - best.x) * Math.cos(best.angle) + (e.y - best.y) * Math.sin(best.angle), oc, 0.45);
        }
        this.addTrauma(0.04 + 0.3 * I); this.kick(-e.nx, -e.ny, 2 + 9 * I);
        break;
      }
      case 'railHit': case 'grind': {
        const RCc = K.rail, tx = -e.ny, ty = e.nx, grind = e.type === 'grind';
        const o = w.orbs[e.a], sp = Math.hypot(o.vx, o.vy) || 1, hx = o.vx / sp, hy = o.vy / sp;
        if (grind) {
          // sparks peel off behind the orb, along the rail
          const n = Math.round((3 + 6 * I) * M) + 1;
          spray(PK_SPARK, e.x, e.y, n, -hx + e.nx * 0.35, -hy + e.ny * 0.35, 0.35, 250, 500 + 900 * I, 0.1, 0.26, 1.6, '#ffffff', 3.5);
          spray(PK_SPARK, e.x, e.y, Math.max(1, n >> 1), -hx + e.nx * 0.2, -hy + e.ny * 0.2, 0.5, 200, 500 + 600 * I, 0.1, 0.24, 1.8, RCc, 3.5);
          this.addTrauma(0.012 * I);
        } else {
          const n = Math.round((6 + 20 * I) * M) + 1;
          spray(PK_SPARK, e.x, e.y, n, tx + e.nx * 0.5, ty + e.ny * 0.5, 0.35, 300, 600 + 1500 * I, 0.1, 0.3, 2, '#ffffff', 3.6);
          spray(PK_SPARK, e.x, e.y, n, -tx + e.nx * 0.5, -ty + e.ny * 0.5, 0.35, 300, 600 + 1500 * I, 0.1, 0.3, 2, RCc, 3.6);
          this.spawnRing(e.x, e.y, 10, 60 + 130 * I, RCc, 4, 0.24, { kind: RING_CRESCENT, nx: e.nx, ny: e.ny });
          let best = null, bd = 1e9;
          for (const rc of w.rails) { const u = railU(rc, e.x, e.y), p = railPoint(rc, u), d = Math.hypot(p[0] - e.x, p[1] - e.y); if (d < bd) { bd = d; best = rc; } }
          if (best) this.ripple(3, best, railU(best, e.x, e.y), RCc, 0.5);
          this.addTrauma(0.04 + 0.3 * I); this.kick(-e.nx, -e.ny, 2 + 9 * I);
        }
        break;
      }
      case 'bumperHit': {
        const BC = K.bumper, n = Math.round((14 + 22 * I) * M) + 2;
        Flares.add(e.x, e.y, 34 + 30 * I, BC, 0.24);
        spray(PK_SPARK, e.x, e.y, n, e.nx, e.ny, 1.0, 500, 1300 + 1300 * I, 0.12, 0.34, 2.2, '#ffffff', 3.4);
        spray(PK_DOT, e.x, e.y, Math.round(10 * M) + 1, e.nx, e.ny, 0.9, 300, 900, 0.2, 0.4, 3.4, BC, 3);
        this.spawnRing(e.x, e.y, 12, 150 + 180 * I, BC, 7, 0.3, { kind: RING_CRESCENT, nx: e.nx, ny: e.ny });
        this.spawnRing(e.x, e.y, 10, 90 + 120 * I, '#ffffff', 4, 0.22, { delay: 0.03 });
        this.bloom(e.x, e.y, 120 + 120 * I, BC, 0.18, true);
        const z = RT.z || 0.4;
        this.addTrauma(0.12 + 0.25 * I); this.kick(e.nx, e.ny, 5 + 10 * I); this.punch = Math.max(this.punch, 0.02);
        PostFx.shock(0.25 + 0.3 * I, e.nx, e.ny);
        break;
      }
      case 'boost': {
        const o = w.orbs[e.a], c = CONFIG.colors.boost;
        spray(PK_SPARK, o.x, o.y, Math.round(14 * M) + 3, -e.nx, -e.ny, 0.45, 400, 1200, 0.12, 0.32, 2.2, '#f4ffe0', 3);
        spray(PK_SPARK, o.x, o.y, Math.round(10 * M) + 2, -e.nx, -e.ny, 0.7, 300, 900, 0.12, 0.3, 2.4, c, 3);
        this.spawnRing(o.x, o.y, 12, 110 + 80 * I, c, 5, 0.26, { kind: RING_CRESCENT, nx: -e.nx, ny: -e.ny });
        this.ghost(0, o.x, o.y, o.r, Math.atan2(-e.ny, -e.nx), c, 0.3, 0, 0, 0, e.nx, e.ny);
        const tr = this.trails[e.a]; tr.snapUntil = this.ft + 0.35;
        if (e.a === 0 || !solo(w)) { CamFx.boost = 1; PostFx.zoomBlur(0.35, RP[e.a].x, RP[e.a].y); }
        this.addTrauma(0.05);
        break;
      }
      case 'reboundSnap': {
        const o = w.orbs[e.a], c = orbColor(e.a), n = Math.round(16 * M) + 3;
        this.ghost(0, o.x, o.y, o.r, Math.atan2(-e.ny, -e.nx), '#ffffff', 0.3, 0, 0, 0, e.nx, e.ny);
        spray(PK_SPARK, o.x, o.y, n, -e.nx, -e.ny, 0.6, 400, 1400, 0.1, 0.28, 2.4, '#ffffff', 3);
        spray(PK_SPARK, o.x, o.y, n, -e.nx, -e.ny, 0.9, 300, 1000, 0.1, 0.3, 2.2, c, 3);
        this.spawnRing(o.x, o.y, 10, 130, '#ffffff', 6, 0.22, { kind: RING_CRESCENT, nx: -e.nx, ny: -e.ny });
        this.spawnRing(o.x, o.y, 12, 105, K.chain, 4.5, 0.26, { delay: 0.02 });
        this.spawnRing(o.x, o.y, 10, 100, c, 4, 0.3, { kind: RING_CRESCENT, nx: e.nx, ny: e.ny, delay: 0.04 });
        this.bloom(o.x, o.y, 90, K.chain, 0.16, true);
        Flares.add(o.x, o.y, 44, c, 0.26);
        this.trails[e.a].snapUntil = this.ft + 0.35;
        Comet.burst(o.x, o.y, 230 + 40 * Math.min(e.chain || 0, 3), '#b98cff', 1, 0.3);
        if (!solo(w) || e.a === 0) PostFx.shock(0.25, e.nx, e.ny);
        this.addTrauma(0.08); this.kick(e.nx, e.ny, 4);
        break;
      }
      case 'railKick': {
        // Rail-Kick: lime/white burst off the rail, forward crescent, staggered pulse ring, punchy kick.
        const o = w.orbs[e.a], c = K.rail, n = Math.round((18 + 20 * I) * M) + 4;
        this.ghost(0, e.x, e.y, o.r, Math.atan2(-e.ny, -e.nx), c, 0.42, 0, 0, 0, e.nx, e.ny);
        spray(PK_SPARK, e.x, e.y, n, -e.nx, -e.ny, 0.7, 500, 1300 + 1300 * I, 0.12, 0.34, 2.6, '#ffffff', 3.2);
        spray(PK_SPARK, e.x, e.y, n, -e.nx, -e.ny, 1.0, 400, 1000 + 1000 * I, 0.12, 0.36, 2.4, c, 3.2);
        spray(PK_DOT, e.x, e.y, Math.round(8 * M) + 2, 1, 0, Math.PI, 200, 700, 0.18, 0.36, 3, c, 3.5);
        this.spawnRing(e.x, e.y, 14, 150 + 120 * I, c, 7, 0.3, { kind: RING_CRESCENT, nx: e.nx, ny: e.ny });
        this.spawnRing(e.x, e.y, 10, 100 + 80 * I, '#ffffff', 4, 0.22, { kind: RING_CRESCENT, nx: -e.nx, ny: -e.ny, delay: 0.03 });
        this.spawnRing(e.x, e.y, 16, 200 + 90 * I, '#eaffc4', 3.5, 0.34, { delay: 0.06 });
        this.bloom(e.x, e.y, 110 + 90 * I, c, 0.18, true);
        Flares.add(e.x, e.y, 50 + 30 * I, c, 0.3);
        const tr = this.trails[e.a]; tr.brk = true; tr.snapUntil = this.ft + 0.4;
        if (!solo(w) || e.a === 0) { PostFx.shock(0.3 + 0.2 * I, e.nx, e.ny); CamFx.focus = Math.max(CamFx.focus, 0.25); CamFx.fx = e.x; CamFx.fy = e.y; }
        this.addTrauma(0.14 + 0.12 * I); this.kick(e.nx, e.ny, 6 + 6 * I); this.punch = Math.max(this.punch, 0.02 + 0.015 * I);
        break;
      }
      case 'snap': {
        const c = orbColor(e.a), o = w.orbs[e.a];
        this.ghost(0, e.x, e.y, o.r, Math.atan2(-e.ny, -e.nx), c, 0.4, 0, 0, 0, e.nx, e.ny);
        spray(PK_SPARK, e.x, e.y, Math.round(12 * M) + 2, 1, 0, Math.PI, 250, 800, 0.1, 0.24, 1.6, '#ffffff', 4);
        spray(PK_SPARK, e.x, e.y, Math.round(8 * M) + 1, -e.nx, -e.ny, 0.6, 300, 900, 0.1, 0.22, 2, c, 4);
        this.spawnRing(e.x, e.y, 14, 70 + 50 * I, c, 4, 0.22);
        const tr = this.trails[e.a]; tr.brk = true; tr.snapUntil = this.ft + 0.2;
        this.addTrauma(0.06);
        break;
      }
      case 'lockoutStart':
        if ((e.duration || 0) > 0.12) this.spawnRing(e.x, e.y, 14, 56 + 40 * I, K.lockout, 2.5, 0.2);
        break;
      case 'shatterEnter': {
        const o = w.orbs[e.a], c = orbColor(e.a);
        spray(PK_SHARD, o.x, o.y, Math.round(10 * M) + 3, 1, 0, Math.PI, 200, 700, 0.4, 0.8, o.r * 0.28, '#ffe0e8', 2.5);
        spray(PK_SPARK, o.x, o.y, Math.round(20 * M) + 4, 1, 0, Math.PI, 300, 1000, 0.15, 0.35, 2, '#ff6b88', 3.5);
        this.spawnRing(o.x, o.y, o.r, 180, '#ff4d6d', 6, 0.44);
        this.spawnRing(o.x, o.y, o.r, 125, '#ffffff', 3.5, 0.3, { delay: 0.05 });
        this.spawnRing(o.x, o.y, o.r, 240, '#ff2d55', 4, 0.56, { delay: 0.1 });
        this.bloom(o.x, o.y, 190, '#ff2d55', 0.36, true);
        Flares.add(o.x, o.y, 55, '#ff4d6d', 0.34);
        this.addTrauma(0.35);
        break;
      }
      case 'coreShatter': {
        const L = w.orbs[e.b], cL = orbColor(e.b), cW = orbColor(e.a);
        this.impactFrame(1, e.x, e.y, 1, e.b,e.nx,e.ny);
        Flares.add(L.x, L.y, 130, '#ffffff', 0.7); PostFx.glitch(1);
        CamFx.kx = L.x; CamFx.ky = L.y; CamFx.tiltDir = Math.random() < 0.5 ? -1 : 1;
        PostFx.zoomBlur(1, L.x, L.y);
        for (let k = 0; k < QL.shards; k++) {
          const a = Math.random() * TAU, sp = 300 + Math.random() * 1400;
          Pool.spawn(PK_SHARD, L.x + Math.cos(a) * L.r * 0.5, L.y + Math.sin(a) * L.r * 0.5, Math.cos(a) * sp + e.nx * 400, Math.sin(a) * sp + e.ny * 400,
            0.8 + Math.random() * 0.7, L.r * (0.18 + Math.random() * 0.4), pal(k % 3 === 0 ? '#ffffff' : cL), 1.4);
        }
        spray(PK_SPARK, L.x, L.y, Math.round(44 * M), 1, 0, Math.PI, 600, 2400, 0.2, 0.55, 2.6, '#ffffff', 2.6);
        spray(PK_DOT, L.x, L.y, Math.round(26 * M), 1, 0, Math.PI, 200, 900, 0.4, 0.9, 4, cL, 2.2);
        this.bloom(L.x, L.y, 900 + 300 * I, cL, 1.1, true);
        this.bloom(L.x, L.y, 420, '#ffffff', 0.6, true);
        this.spawnRing(L.x, L.y, 20, 460, '#ffffff', 10, 0.55);
        this.spawnRing(L.x, L.y, 20, 330, cL, 7, 0.7, { delay: 0.05 });
        this.spawnRing(e.x, e.y, 20, 380, cW, 6, 0.6, { kind: RING_CRESCENT, nx: e.nx, ny: e.ny, delay: 0.1 });
        this.addTrauma(1); this.kick(e.nx, e.ny, 22); this.punch = Math.max(this.punch, 0.09);
        break;
      }
      case 'ringOut': {
        const L = w.orbs[e.b], cL = orbColor(e.b), RC = K.rift;
        let ri = 0, bd = 1e9;
        w.rifts.forEach((r, i) => { const d = Math.hypot(r.mx - e.x, r.my - e.y); if (d < bd) { bd = d; ri = i; } });
        const r = w.rifts[ri];
        if (RiftFx[ri]) RiftFx[ri].flare = 1;
        Flares.add(r.mx, r.my, 120, CONFIG.colors.rift, 0.6); PostFx.glitch(0.8);
        CamFx.kx = r.mx + r.ix * 260; CamFx.ky = r.my + r.iy * 260; CamFx.tiltDir = Math.random() < 0.5 ? -1 : 1;
        PostFx.zoomBlur(0.75, r.mx, r.my);
        const sp = Math.hypot(L.vx, L.vy) || 1, hx = L.vx / sp, hy = L.vy / sp;
        // streak: from the last visible position, deep into the pocket along the launch heading
        const outN = -(r.ix * hx + r.iy * hy);                 // component of heading pointing outward
        const toMouth = Math.max(0, (L.x - r.mx) * -r.ix + (L.y - r.my) * -r.iy);   // already past the mouth
        const travel = outN > 0.15 ? clamp((r.depth * 0.85 - toMouth) / outN, 30, 900) : 160;
        this.ghost(1, RP[e.b].x, RP[e.b].y, L.r, Math.atan2(hy, hx), cL, 0.55, hx, hy, travel);
        const b = takeSlot(this.beams);
        b.on = true; b.x = r.mx; b.y = r.my; b.ix = r.ix; b.iy = r.iy; b.w = Math.min(r.width, 420); b.color = RC; b.life = b.max = 1.3;
        // energy sucked into the pocket
        for (let k = 0; k < Math.round(34 * M) + 6; k++) {
          const along = (Math.random() - 0.5) * r.width, inside = 40 + Math.random() * 260;
          const px = r.mx + (r.iy !== 0 ? along : 0) + r.ix * inside, py = r.my + (r.ix !== 0 ? along : 0) + r.iy * inside;
          const v = 500 + Math.random() * 900;
          Pool.spawn(PK_SPARK, px, py, -r.ix * v + (Math.random() - 0.5) * 200, -r.iy * v + (Math.random() - 0.5) * 200, 0.25 + Math.random() * 0.3, 2.2, pal(k % 2 ? RC : '#ffffff'), 1.5);
        }
        spray(PK_DOT, r.mx, r.my, Math.round(16 * M), -r.ix, -r.iy, 1.1, 200, 700, 0.3, 0.7, 4, cL, 2.5);
        this.spawnRing(r.mx, r.my, 20, 300, RC, 8, 0.6, { kind: RING_CRESCENT, nx: r.ix, ny: r.iy });
        this.spawnRing(r.mx, r.my, 20, 220, '#ffffff', 5, 0.4, { kind: RING_CRESCENT, nx: r.ix, ny: r.iy, delay: 0.06 });
        this.bloom(r.mx, r.my, 420, RC, 0.9, false);
        this.addTrauma(0.7); this.kick(-r.ix, -r.iy, 16); this.punch = Math.max(this.punch, 0.05);
        break;
      }
      case 'roundStart': this.clear(); CamFx.focus = 0; CamFx.boost = 0; PostFx.zb = 0; PostFx.sh = 0; break;
      case 'roundGo': this.goPulse = 1; break;
      case 'roundEnd': case 'hitStop': default: break;
    }
  },

  // Per-frame update. `frozen` = sim hit-stop is active (world effects hold still).
  // Real-time (rdt) drives screen effects; fx-time (fdt) follows hit-stop and KO slow-mo.
  goPulse: 0,
  update(w, dtIn, frozen) {
    let dt = dtIn;
    if (FxDbg.freeze) { dt = FxDbg.pending; FxDbg.pending = 0; }
    const rdt = dt, fdt = frozen ? 0 : dt * (w.timeScale || 1);
    this.ft += fdt; this.rt += rdt;
    const ft = this.ft;

    // trails (sample the interpolated render position once per frame)
    for (let id = 0; id < 2; id++) {
      const o = w.orbs[id], tr = this.trails[id];
      if (o.alive && fdt > 0 && w.phase !== 'countdown' && w.phase !== 'menu') {
        const px = RP[id].x, py = RP[id].y;
        let f = (o.lockoutTimer > 0 ? 1 : 0) | (ft < tr.snapUntil ? 2 : 0);
        if (tr.n > 0) {
          const li = (tr.head + tr.n - 1) % TRN;
          if (Math.hypot(px - tr.x[li], py - tr.y[li]) > 700) tr.brk = true;   // teleport / round reset
        }
        if (tr.brk) { f |= 4; tr.brk = false; }
        trailPush(tr, px, py, ft, Math.hypot(o.vx, o.vy) / Math.max(1, o.stats.topSpeed), f);
      }
      while (tr.n > 0 && (ft - tr.t[tr.head] > QL.trailAge || tr.n > QL.trailPts)) { tr.head = (tr.head + 1) % TRN; tr.n--; }
    }

    Comet.update(w, ft, fdt, rdt);

    // particles
    if (fdt > 0) {
      for (let i = Pool.n - 1; i >= 0; i--) {
        Pool.life[i] -= fdt;
        if (Pool.life[i] <= 0) { Pool.kill(i); continue; }
        const d = Math.exp(-Pool.drag[i] * fdt);
        Pool.vx[i] *= d; Pool.vy[i] *= d;
        Pool.x[i] += Pool.vx[i] * fdt; Pool.y[i] += Pool.vy[i] * fdt;
        Pool.rot[i] += Pool.vrot[i] * fdt;
      }
    }
    for (const r of this.rings) if (r.on) { if (r.delay > 0) r.delay -= fdt; else { r.life -= fdt; if (r.life <= 0) r.on = false; } }
    for (const g of this.ghosts) if (g.on) { g.life -= fdt; if (g.life <= 0) g.on = false; }
    for (const r of this.ripples) if (r.on) { r.life -= fdt; if (r.life <= 0) r.on = false; }
    for (const b of this.blooms) if (b.on) { b.life -= fdt; if (b.life <= 0) b.on = false; }
    for (const b of this.beams) if (b.on) { b.life -= rdt; if (b.life <= 0) b.on = false; }
    for (const t of this.texts) if (t.on) { t.life -= rdt; t.y -= 34 / (RT.z || 0.4) * rdt; if (t.life <= 0) t.on = false; }
    for (const f of this.flashes) if (f.on) { f.life -= rdt; if (f.life <= 0) f.on = false; }
    if (IF.on) { if(IF.fresh)IF.fresh=false;else IF.t += rdt; if (IF.t >= IF.dur) IF.on = false; }
    PostFx.update(rdt);
    if (this.goPulse > 0) this.goPulse = Math.max(0, this.goPulse - rdt * 1.6);

    // shake / kick / zoom punch (real time)
    this.trauma = Math.max(0, this.trauma - rdt * 2.4);
    const kd = Math.exp(-16 * rdt); this.kx *= kd; this.ky *= kd;
    this.punch *= Math.exp(-9 * rdt);

    // orb state: swirl spin, dominance glow, leaking embers when shattered/critical
    for (let id = 0; id < 2; id++) {
      const o = w.orbs[id], s = OS[id];
      const spd = Math.hypot(o.vx, o.vy);
      s.spin += fdt * (3 + spd / 220);
      s.roll += fdt * 0.6;
      s.win = Math.max(0, s.win - rdt * 3);
      if (o.alive && fdt > 0 && w.phase !== 'countdown') {
        const crit = o.integrity < CONFIG.combat.integrityLow;
        if (o.shattered || crit) {
          s.ember -= fdt;
          const every = o.shattered ? QL.emberEvery : QL.emberEvery * 5;
          let guard = 0;
          while (s.ember < 0 && guard++ < 4) {
            s.ember += every;
            const a = Math.random() * TAU, sp = 90 + Math.random() * (o.shattered ? 320 : 160);
            const c = o.shattered ? (Math.random() < 0.45 ? '#ffffff' : Math.random() < 0.5 ? '#ff5c7a' : orbColor(id)) : '#ffb3c1';
            Pool.spawn(o.shattered ? PK_SPARK : PK_EMBER, o.x + Math.cos(a) * o.r * 0.9, o.y + Math.sin(a) * o.r * 0.9,
              Math.cos(a) * sp + o.vx * 0.25, Math.sin(a) * sp + o.vy * 0.25, 0.25 + Math.random() * 0.35, o.shattered ? 2.6 : 2.4, pal(c), 2.5);
          }
        }
      }
      // HUD damage ghost: holds briefly after a hit, then drains toward the real value
      if (o.integrity < s.hudShown - 0.01) { s.hudGhost = Math.max(s.hudGhost, s.hudShown); s.hudHold = 0.45; s.hudHit = 1; }
      else if (o.integrity > s.hudShown + 0.01) { s.hudGhost = o.integrity; }
      s.hudShown = o.integrity;
      if (s.hudHold > 0) s.hudHold -= rdt; else s.hudGhost = Math.max(s.hudShown, s.hudGhost - 55 * rdt);
      s.hudHit = Math.max(0, s.hudHit - rdt * 4);
    }

    // Void Rift danger: brighter when a low-integrity orb is close
    while (RiftFx.length < w.rifts.length) RiftFx.push({ danger: 0, flare: 0 });
    for (let i = 0; i < w.rifts.length; i++) {
      const r = w.rifts[i], st = RiftFx[i];
      let d = 0;
      for (const o of w.orbs) {
        if (!o.alive) continue;
        const low = o.shattered ? 1 : clamp((CONFIG.combat.integrityHigh - o.integrity) / CONFIG.combat.integrityHigh, 0, 1);
        const prox = 1 - clamp((Math.hypot(o.x - r.mx, o.y - r.my) - r.width * 0.3) / 1000, 0, 1);
        d = Math.max(d, prox * prox * (0.12 + 0.88 * low));
      }
      st.danger += (d - st.danger) * (1 - Math.exp(-6 * rdt));
      st.flare = Math.max(0, st.flare - rdt * 0.8);
      if (st.danger > 0.3 && fdt > 0 && Math.random() < st.danger * fdt * 30) {       // suction motes
        const along = (Math.random() - 0.5) * r.width, inside = 60 + Math.random() * 240;
        const px = r.mx + (r.iy !== 0 ? along : 0) + r.ix * inside, py = r.my + (r.ix !== 0 ? along : 0) + r.iy * inside;
        Pool.spawn(PK_DOT, px, py, -r.ix * (200 + 300 * st.danger), -r.iy * (200 + 300 * st.danger), 0.5, 2.4, pal(CONFIG.colors.rift), 0.5);
      }
    }

    // screen-edge speed lines (follow the camera's orb)
    updateSpeedLines(w, rdt);
    this.shake = Math.hypot(this.kx, this.ky) + this.trauma * this.trauma * 20;
  }
};
