import { TAU } from '../math.js';
import { QL } from './quality.js';

// ---- Particle pool (struct of arrays, hard cap, no per-frame allocation) -------------------
export const PK_DOT = 0, PK_SPARK = 1, PK_SHARD = 2, PK_EMBER = 3;
const PCAP = 600;
export const PAL = [], PALI = Object.create(null);
export function pal(c) { let i = PALI[c]; if (i === undefined) { i = PALI[c] = PAL.length; PAL.push(c); } return i; }
export const Pool = {
  n: 0, cursor: 0,
  x: new Float32Array(PCAP), y: new Float32Array(PCAP), vx: new Float32Array(PCAP), vy: new Float32Array(PCAP),
  life: new Float32Array(PCAP), max: new Float32Array(PCAP), size: new Float32Array(PCAP), drag: new Float32Array(PCAP),
  rot: new Float32Array(PCAP), vrot: new Float32Array(PCAP), kind: new Uint8Array(PCAP), col: new Uint16Array(PCAP),
  spawn(kind, x, y, vx, vy, life, size, colIdx, drag) {
    let i;
    if (this.n < QL.maxParticles) i = this.n++;
    else { i = this.cursor; this.cursor = (this.cursor + 1) % Math.max(1, this.n); }   // full: recycle oldest-ish
    this.x[i] = x; this.y[i] = y; this.vx[i] = vx; this.vy[i] = vy; this.life[i] = life; this.max[i] = life;
    this.size[i] = size; this.drag[i] = drag; this.kind[i] = kind; this.col[i] = colIdx;
    this.rot[i] = Math.random() * TAU; this.vrot[i] = (Math.random() - 0.5) * 24;
    return i;
  },
  kill(i) {
    const j = --this.n;
    if (i !== j) {
      this.x[i] = this.x[j]; this.y[i] = this.y[j]; this.vx[i] = this.vx[j]; this.vy[i] = this.vy[j];
      this.life[i] = this.life[j]; this.max[i] = this.max[j]; this.size[i] = this.size[j]; this.drag[i] = this.drag[j];
      this.rot[i] = this.rot[j]; this.vrot[i] = this.vrot[j]; this.kind[i] = this.kind[j]; this.col[i] = this.col[j];
    }
    if (this.cursor >= this.n) this.cursor = 0;
  }
};
// Spray helper: `count` particles in a cone around (dx,dy) (spread in rad, PI = full circle).
export function spray(kind, x, y, count, dx, dy, spread, spMin, spMax, lifeMin, lifeMax, size, color, drag) {
  const ci = pal(color), base = Math.atan2(dy, dx);
  for (let k = 0; k < count; k++) {
    const a = base + (Math.random() * 2 - 1) * spread, sp = spMin + Math.random() * (spMax - spMin);
    Pool.spawn(kind, x, y, Math.cos(a) * sp, Math.sin(a) * sp, lifeMin + Math.random() * (lifeMax - lifeMin), size * (0.7 + Math.random() * 0.6), ci, drag);
  }
}

// ---- Small fixed pools for rings, texts, ghosts, ripples, blooms, beams, flashes -------------
export function makePool(n, proto) { const a = []; for (let i = 0; i < n; i++) a.push(Object.assign({ on: false }, proto)); return a; }
export function takeSlot(pool) {
  let best = pool[0];
  for (let i = 0; i < pool.length; i++) { const p = pool[i]; if (!p.on) return p; if (p.life < best.life) best = p; }
  return best;                                                // full: steal the one closest to dying
}
export const RING_CIRCLE = 0, RING_CRESCENT = 1, RING_SPLIT = 2;

// Trails: ring buffer per orb. Flags: 1 = in lockout, 2 = post-snap hot segment, 4 = break before this point.
export const TRN = 64;
export function makeTrail() {
  return { x: new Float32Array(TRN), y: new Float32Array(TRN), t: new Float32Array(TRN), s: new Float32Array(TRN), f: new Uint8Array(TRN),
    head: 0, n: 0, snapUntil: -1, brk: false };
}
export function trailPush(tr, x, y, t, s, f) {
  let i;
  if (tr.n < TRN) { i = (tr.head + tr.n) % TRN; tr.n++; } else { i = tr.head; tr.head = (tr.head + 1) % TRN; }
  tr.x[i] = x; tr.y[i] = y; tr.t[i] = t; tr.s[i] = s; tr.f[i] = f;
}
export const _L = new Float32Array(TRN * 2), _R = new Float32Array(TRN * 2), _W = new Float32Array(TRN);

// Per-orb render state (spin phase, win glow, ember timer, HUD damage ghost)
export const OS = [0, 1].map(() => ({ spin: 0, roll: Math.random() * TAU, win: 0, ember: 0, crit: 0,
  hudShown: 100, hudGhost: 100, hudHold: 0, hudHit: 0, rbReady: false, rbPop: 0, cdPop: 0 }));
export const RiftFx = [];                                             // per rift: { danger, flare }
export const SL = { n: 32, x: new Float32Array(32), y: new Float32Array(32), len: new Float32Array(32), k: new Float32Array(32), amt: 0, dx: 1, dy: 0 };
for (let i = 0; i < SL.n; i++) { SL.x[i] = -1e4; SL.y[i] = -1e4; }
// Rebound chain: staggered gold pulse rings scaled by chain length (no floating text clutter).

export const IF = { on: false, t: 0, dur: 0, lightAt: 1, alpha: 1, kind: 0, wx: 0, wy: 0, lx: 0, ly: 0, lr: 0, loser: -1, n: 0, nx: 1, ny: 0,
  ang: new Float32Array(64), wid: new Float32Array(64), inner: new Float32Array(64) };
export const FxDbg = { freeze: false, pending: 0 };
export const DASH = [22, 16], NODASH = [];
export const easeOutCubic = t => 1 - (1 - t) * (1 - t) * (1 - t);
export function easeOutBack(t, s = 1.9) { const u = t - 1; return 1 + (s + 1) * u * u * u + s * u * u; }
export function noise1(t) { return Math.sin(t * 1.7) * 0.5 + Math.sin(t * 3.13 + 1.1) * 0.3 + Math.sin(t * 7.77 + 2.3) * 0.2; }
