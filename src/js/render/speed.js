import { TAU, clamp } from '../math.js';
import { solo } from '../sim/world.js';
import { ctx, ui, world } from '../state.js';
import { V } from './core.js';
import { QL } from './quality.js';
import { Settings } from './settings.js';
import { SL } from './particles.js';
import { applyCanvasSize } from '../ui/menu.js';
import { dbg } from '../main.js';

// Adaptive resolution: on Auto quality, render below native pixel density when frames run long,
// and climb back when there's headroom. Steps of 0.1 between 0.6× and 1×.
export const DynRes = {
  rs: 1, min: 0.6, acc: 0, n: 0, slow: 0, fast: 0,
  frame(dt) {
    if (Settings.quality !== 'auto' || ui.menuOpen || world.phase === 'menu' || dbg.paused) { this.acc = this.n = this.slow = this.fast = 0; return; }
    if (dt <= 0 || dt > 0.25) return;
    this.acc += dt; this.n++;
    if (this.acc < 0.5) return;
    const avg = this.acc / this.n; this.acc = this.n = 0;
    if (avg > 0.0185) { this.fast = 0; if (++this.slow >= 2 && this.rs > this.min + 1e-6) { this.set(this.rs - 0.1); this.slow = 0; } }
    else if (avg < 0.0172) { this.slow = 0; if (++this.fast >= 8 && this.rs < 1 - 1e-6) { this.set(this.rs + 0.1); this.fast = 0; } }
    else this.slow = this.fast = 0;
  },
  set(v) { this.rs = clamp(Math.round(v * 10) / 10, this.min, 1); applyCanvasSize(); },
  reset() { this.acc = this.n = this.slow = this.fast = 0; if (this.rs !== 1) this.set(1); }
};

// ---- Screen-edge speed lines ----------------------------------------------------------------
function speedFollow(w) {
  const A = w.orbs[0], B = w.orbs[1];
  if (solo(w)) return A.alive ? A : null;
  if (A.alive && B.alive) return Math.hypot(A.vx, A.vy) / A.stats.topSpeed >= Math.hypot(B.vx, B.vy) / B.stats.topSpeed ? A : B;
  return A.alive ? A : B.alive ? B : null;
}
export function updateSpeedLines(w, rdt) {
  const o = speedFollow(w);
  let amt = 0;
  if (o && w.phase === 'play') {
    const sp = Math.hypot(o.vx, o.vy);
    amt = clamp((sp / Math.max(1, o.stats.topSpeed) - 0.6) / 0.35, 0, 1);
    if (sp > 1) { SL.dx = o.vx / sp; SL.dy = o.vy / sp; }
  }
  SL.amt += (amt - SL.amt) * (1 - Math.exp(-8 * rdt));
  if (SL.amt < 0.02 || rdt <= 0) return;
  const n = Math.min(SL.n, QL.speedLines), W = V.W, H = V.H, v = (1500 + 1700 * SL.amt) * rdt;
  for (let i = 0; i < n; i++) {
    SL.x[i] -= SL.dx * v * SL.k[i]; SL.y[i] -= SL.dy * v * SL.k[i];
    if (SL.x[i] < -160 || SL.x[i] > W + 160 || SL.y[i] < -160 || SL.y[i] > H + 160) {
      // respawn on the screen border ahead of the motion so lines sweep along the edges
      const ang = Math.random() * TAU, ex = Math.cos(ang), ey = Math.sin(ang);
      const lead = ex * SL.dx + ey * SL.dy > -0.2 ? 1 : -1;
      SL.x[i] = W / 2 + ex * lead * W * (0.5 + Math.random() * 0.12);
      SL.y[i] = H / 2 + ey * lead * H * (0.5 + Math.random() * 0.12);
      SL.len[i] = 30 + Math.random() * 80; SL.k[i] = 0.7 + Math.random() * 0.6;
    }
  }
}
export function drawSpeedLines() {
  if (SL.amt < 0.02) return;
  const n = Math.min(SL.n, QL.speedLines), cx = V.W / 2, cy = V.H / 2;
  ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = '#d8f4ff'; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
  const base = 0.4 * SL.amt * (Settings.reduceFlash ? 0.5 : 1);
  for (let band = 0; band < 2; band++) {                       // two alpha bands, one path each
    ctx.globalAlpha = base * (band ? 1 : 0.45);
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const x = SL.x[i], y = SL.y[i], ex = (x - cx) / cx, ey = (y - cy) / cy, rho = Math.sqrt(ex * ex + ey * ey);
      if (rho < 0.78 || (band === 0) !== (rho < 0.95)) continue;
      const L = SL.len[i] * (0.4 + 0.6 * SL.amt);
      ctx.moveTo(x, y); ctx.lineTo(x - SL.dx * L, y - SL.dy * L);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.lineCap = 'butt';
}
