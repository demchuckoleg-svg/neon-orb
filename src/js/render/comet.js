import { CONFIG } from '../config.js';
import { TAU, clamp } from '../math.js';
import { ctx } from '../state.js';
import { RP, RT, V } from './core.js';
import { QL, QP } from './quality.js';
import { Settings } from './settings.js';
import { glowAt, orbColor } from './colors.js';
import { Cam } from './camera.js';

// ===================== RUSH COMET LAYER =====================
// The Rush flurry, drawn like an anime multi-hit: every rush leaves a thin comet streak that hangs in
// the air and fades (so overshoots and curve-backs stay readable), each strike pops a spiky starburst
// with a 4-point sparkle, a rush launch fires radial light rays, and the arena dims while a combo runs.
const CN = 160, HAZE = '#a46bff';
function makeComet() { return { x: new Float32Array(CN), y: new Float32Array(CN), t: new Float32Array(CN), seg: new Int32Array(CN), head: 0, n: 0, segId: 0, rec: false }; }

export const Comet = {
  tails: [makeComet(), makeComet()],
  bursts: [], dim: 0, life: 0.75,

  clear() { for (const c of this.tails) { c.n = 0; c.head = 0; c.rec = false; } this.bursts.length = 0; this.dim = 0; },

  // A strike: spiky star + long-lived sparkle cross. kind 0 = hit starburst, 1 = launch rays.
  burst(x, y, size, color, kind, life) {
    if (this.bursts.length > 10) this.bursts.shift();
    const n = kind ? 10 : 12 + ((Math.random() * 5) | 0), len = new Float32Array(n);
    for (let i = 0; i < n; i++) len[i] = kind ? 0.75 + Math.random() * 0.5 : (i % 2 ? 0.45 : 0.8) + Math.random() * 0.5;
    this.bursts.push({ x, y, s: size, c: color, kind, n, len, rot: Math.random() * TAU, spin: (Math.random() < 0.5 ? -1 : 1) * (kind ? 2.2 : 0.6), life, max: life });
  },

  update(w, ft, fdt, rdt) {
    this.life = QL === QP.low ? 0.55 : 0.75;
    let want = 0;
    for (let id = 0; id < 2; id++) {
      const o = w.orbs[id], c = this.tails[id];
      // record while a rush is live, and through the ricochet after a rush strike (the overshoot + curve-back)
      const rec = o.alive && w.phase === 'play' && (o.armed || (o.chain > 0 && w.t - o.lastHitAt < 0.4));
      if (rec) want = Math.max(want, o.chain > 0 ? 1 : 0.6);
      if (rec && fdt > 0) {
        if (!c.rec) c.segId++;
        const px = RP[id].x, py = RP[id].y, li = (c.head + c.n - 1) % CN;
        if (!c.rec || c.n === 0 || Math.hypot(px - c.x[li], py - c.y[li]) > 6) {
          const k = c.n < CN ? (c.head + c.n++) % CN : (c.head = (c.head + 1) % CN, (c.head + CN - 1) % CN);
          c.x[k] = px; c.y[k] = py; c.t[k] = ft; c.seg[k] = c.segId;
        }
      }
      c.rec = rec;
      while (c.n > 0 && ft - c.t[c.head] > this.life) { c.head = (c.head + 1) % CN; c.n--; }
    }
    this.dim += (want - this.dim) * (1 - Math.exp(-(want > this.dim ? 10 : 3) * rdt));
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.life -= fdt > 0 ? fdt : rdt * 0.25; b.rot += b.spin * rdt;
      if (b.life <= 0) this.bursts.splice(i, 1);
    }
  },

  // Screen-space dim drawn under the orbs: the arena sinks into violet dark so the streaks pop.
  drawDim() {
    if (this.dim < 0.01) return;
    ctx.save(); ctx.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.42 * this.dim; ctx.fillStyle = '#0a0216'; ctx.fillRect(0, 0, V.W, V.H);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.10 * this.dim; ctx.fillStyle = '#3a0f5c'; ctx.fillRect(0, 0, V.W, V.H);
    ctx.restore();
  },

  // Comet streaks: tapered ribbons whose width and glow shrink with age, white-hot core, violet haze.
  drawTails(w, ft) {
    const z = RT.z;
    ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let id = 0; id < 2; id++) {
      const c = this.tails[id], n = c.n;
      if (n < 2) continue;
      const o = w.orbs[id], r = Math.max(o.r, CONFIG.cam.minOrbPx / V.zoom), col = orbColor(id);
      const passes = [[HAZE, 1.25, 0.24], [col, 0.6, 0.6], ['#ffffff', 0.18, 0.95]];
      for (const [color, wm, am] of passes) {
        ctx.strokeStyle = color;
        for (let i = 1; i < n; i++) {
          const k0 = (c.head + i - 1) % CN, k1 = (c.head + i) % CN;
          if (c.seg[k0] !== c.seg[k1]) continue;
          const age = clamp((ft - c.t[k1]) / this.life, 0, 1), fresh = 1 - age;
          // taper toward the tail end of each streak as well as with age
          const lw = Math.max(1.2 / z, r * 2 * wm * fresh * fresh * (0.35 + 0.65 * Math.min(1, i / 18)));
          ctx.globalAlpha = am * fresh;
          ctx.lineWidth = lw;
          ctx.beginPath(); ctx.moveTo(c.x[k0], c.y[k0]); ctx.lineTo(c.x[k1], c.y[k1]); ctx.stroke();
        }
      }
      // comet head: a stretched glint leading the orb while the rush is live
      if (o.alive && (o.armed || c.rec)) {
        const sp = Math.hypot(o.vx, o.vy) || 1, sc = z * V.dpr, a = Math.atan2(o.vy, o.vx);
        ctx.save(); ctx.translate(RP[id].x, RP[id].y); ctx.rotate(a); ctx.scale(2.6, 0.7);
        glowAt('glow', col, 0, 0, r * 1.7, 0.75, sc * 2.6);
        glowAt('glow', '#ffffff', r * 0.25, 0, r * 0.8, 0.9, sc * 2.6);
        ctx.restore();
        sparkle(RP[id].x, RP[id].y, r * (1.6 + 0.25 * Math.sin(ft * 40)), '#ffffff', 0.7, ft * 3);
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  },

  drawBursts() {
    if (!this.bursts.length) return;
    const sc = RT.z * V.dpr;
    ctx.globalCompositeOperation = 'lighter';
    for (const b of this.bursts) {
      const t = 1 - b.life / b.max, k = 1 - t;
      if (b.kind === 0) {
        // spiky starburst: snaps open fast, then thins out
        const grow = t < 0.18 ? t / 0.18 : 1 + 0.25 * (t - 0.18);
        const S = b.s * grow, a = t < 0.5 ? 1 : 1 - (t - 0.5) / 0.5;
        glowAt('glow', b.c, b.x, b.y, S * 1.5, 0.8 * a, sc);
        star(b, S * 1.15, S * 0.16, b.c, 0.55 * a);
        star(b, S * 0.85, S * 0.08, '#ffffff', 0.95 * a * (t < 0.35 ? 1 : 0.6));
        glowAt('core', '#ffffff', b.x, b.y, S * 0.3, a, sc);
        sparkle(b.x, b.y, b.s * (1.6 + 1.2 * Math.min(1, t * 4)), '#ffffff', k * k, -Cam.rot);
      } else {
        // launch rays: thin needles of light flaring out from the orb
        const S = b.s * (0.6 + 0.8 * Math.min(1, t * 3)), a = k * k;
        star(b, S, S * 0.03, b.c, 0.7 * a);
        star(b, S * 0.7, S * 0.015, '#ffffff', 0.9 * a);
        glowAt('glow', b.c, b.x, b.y, S * 0.45, 0.6 * a, sc);
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
};

function star(b, R, r0, color, alpha) {
  if (alpha < 0.01) return;
  ctx.globalAlpha = Math.min(1, alpha); ctx.fillStyle = color;
  ctx.beginPath();
  const n = b.n, step = TAU / n;
  for (let i = 0; i < n; i++) {
    const a = b.rot + i * step, L = R * b.len[i];
    const al = a - step * 0.5, ar = a + step * 0.5;
    if (i === 0) ctx.moveTo(b.x + Math.cos(al) * r0, b.y + Math.sin(al) * r0);
    ctx.lineTo(b.x + Math.cos(a) * L, b.y + Math.sin(a) * L);
    ctx.lineTo(b.x + Math.cos(ar) * r0, b.y + Math.sin(ar) * r0);
  }
  ctx.closePath(); ctx.fill();
}

// 4-point lens sparkle: two long thin diamonds + two short diagonal ones.
function sparkle(x, y, L, color, alpha, rot) {
  if (Settings.reduceFlash) alpha *= 0.5;
  if (alpha < 0.01) return;
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  ctx.globalAlpha = Math.min(1, alpha); ctx.fillStyle = color;
  const wd = L * 0.055;
  for (let q = 0; q < 2; q++) {
    const s = q ? 0.45 : 1;
    ctx.beginPath();
    ctx.moveTo(-L * s, 0); ctx.lineTo(0, -wd); ctx.lineTo(L * s, 0); ctx.lineTo(0, wd); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -L * s); ctx.lineTo(wd, 0); ctx.lineTo(0, L * s); ctx.lineTo(-wd, 0); ctx.closePath(); ctx.fill();
    ctx.rotate(Math.PI / 4);
  }
  ctx.restore();
}
