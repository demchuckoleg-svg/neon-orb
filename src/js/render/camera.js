import { CONFIG } from '../config.js';
import { DEG, clamp, lerp } from '../math.js';
import { solo } from '../sim/world.js';
import { canvas, ctx } from '../state.js';
import { RP, V } from './core.js';
import { QL } from './quality.js';
import { Settings } from './settings.js';
import { Flares } from './tech.js';
import { toSX, toSY } from './hud.js';

// ---- Camera (render-side; screen-normalized zoom) ----------------------------
// Camera "dynamic frames": duel framing (pull the opponent into shot when close), hit focus
// (lean + punch toward big impacts), boost zoom-out, and a KO cinematic (lock-on, zoom, tilt, letterbox).
export const CamFx = { boost: 0, focus: 0, fx: 0, fy: 0, ko: 0, kx: 0, ky: 0, tilt: 0, tiltDir: 1, letter: 0, duel: 0 };
export const Cam = {
  x: 0, y: 0, zoom: 0.4, ready: false, rot: 0,
  snap() { this.ready = false; },
  update(w, dt) {
    const C = CONFIG.cam, short = Math.min(V.W, V.H);
    const A = w.orbs[0], B = w.orbs[1];
    const both = !solo(w) || !A.alive || w.phase==='countdown';
    let fx, fy, vx, vy, span;
    const topOf = o => Math.max(1, o.stats.topSpeed);
    if (both && A.alive && B.alive) {
      fx = (RP[0].x + RP[1].x) / 2; fy = (RP[0].y + RP[1].y) / 2;
      vx = (A.vx + B.vx) / 2; vy = (A.vy + B.vy) / 2;
      const r = Math.max(Math.hypot(A.vx, A.vy) / topOf(A), Math.hypot(B.vx, B.vy) / topOf(B));
      span = lerp(C.spanRest, C.spanTop, clamp(r, 0, C.spanOverMax));
    } else {
      const f = (A.alive || !B.alive) ? A : B, id = f.id;
      fx = RP[id].x; fy = RP[id].y; vx = f.vx; vy = f.vy;
      span = lerp(C.spanRest, C.spanTop, clamp(Math.hypot(vx, vy) / topOf(f), 0, C.spanOverMax));
    }
    span *= 1 + 0.2 * CamFx.boost;                                   // boost: pull back to sell the speed
    let tx = fx + vx * C.lookAhead, ty = fy + vy * C.lookAhead;
    let tz = short / span;
    if (both && A.alive && B.alive) {   // frame both orbs, clamped
      const nw = Math.abs(RP[0].x - RP[1].x) + 2 * C.fitMargin, nh = Math.abs(RP[0].y - RP[1].y) + 2 * C.fitMargin;
      tz = Math.min(tz, V.W / nw, V.H / nh);
      tx = (RP[0].x + RP[1].x) / 2 + vx * C.lookAhead * 0.5; ty = (RP[0].y + RP[1].y) / 2 + vy * C.lookAhead * 0.5;
    } else if (solo(w) && A.alive && B.alive && w.phase === 'play') {
      // duel framing: as the bot closes in, lean toward it and widen so you see the hit coming
      const dx = RP[1].x - RP[0].x, dy = RP[1].y - RP[0].y, dist = Math.hypot(dx, dy);
      const want = clamp((C.duelFar - dist) / (C.duelFar - C.duelNear), 0, 1);
      CamFx.duel += (want - CamFx.duel) * (1 - Math.exp(-3 * dt));
      const f = CamFx.duel * CamFx.duel * (3 - 2 * CamFx.duel);
      if (f > 0.001) {
        const mx = RP[0].x + dx * 0.5 + vx * C.lookAhead * 0.4, my = RP[0].y + dy * 0.5 + vy * C.lookAhead * 0.4;
        const nw = Math.abs(dx) + 2 * C.fitMargin, nh = Math.abs(dy) + 2 * C.fitMargin;
        const fitZ = Math.max(Math.min(tz, V.W / nw, V.H / nh), short / C.spanMax2P, tz * C.duelMaxOut);
        tx = lerp(tx, mx, f); ty = lerp(ty, my, f); tz = lerp(tz, fitZ, f);
      }
    } else CamFx.duel = 0;
    // hit focus: lean toward the impact and tighten for a beat
    if (CamFx.focus > 0.01) { const k = 0.35 * CamFx.focus; tx = lerp(tx, CamFx.fx, k); ty = lerp(ty, CamFx.fy, k); tz *= 1 + 0.12 * CamFx.focus; }
    // KO cinematic
    const koOn = (w.phase === 'roundEnd' || w.phase === 'matchEnd') && w.ko;
    const koT = koOn ? CONFIG.match.roundEnd - w.phaseTimer : 99;
    const want = koOn ? (koT < 1.6 ? 1 : clamp(1 - (koT - 1.6) / 0.7, 0, 1)) : 0;
    CamFx.ko += (want - CamFx.ko) * (1 - Math.exp(-(want > CamFx.ko ? 9 : 4) * dt));
    if (CamFx.ko > 0.001) {
      const k = CamFx.ko * CamFx.ko * (3 - 2 * CamFx.ko);
      tx = lerp(tx, CamFx.kx, k); ty = lerp(ty, CamFx.ky, k); tz = lerp(tz, short / (C.spanRest * 0.72), k);
    }
    CamFx.letter = CamFx.ko;
    const tilt = (Settings.reduceFlash ? 0 : 2.6 * DEG) * CamFx.ko * CamFx.tiltDir;
    // decay
    CamFx.boost = Math.max(0, CamFx.boost - dt * 1.4);
    CamFx.focus *= Math.exp(-4.5 * dt);
    if (!this.ready) { this.x = tx; this.y = ty; this.zoom = tz; this.rot = 0; this.ready = true; }
    else {
      const fast = CamFx.ko > 0.05 ? 1.8 : 1;
      const kp = 1 - Math.exp(-C.followRate * fast * dt), kz = 1 - Math.exp(-C.zoomRate * fast * dt);
      this.x += (tx - this.x) * kp; this.y += (ty - this.y) * kp; this.zoom += (tz - this.zoom) * kz;
      this.rot += (tilt - this.rot) * (1 - Math.exp(-6 * dt));
    }
    if (both && A.alive && B.alive) {
      // Bound the lag of the follow camera when players separate quickly.
      const mw = Math.max(32,V.W/2-36), mh = Math.max(32,V.H/2-Math.min(88+V.safe.top,V.H*.24));
      const dx = Math.abs(RP[0].x-RP[1].x)/2, dy = Math.abs(RP[0].y-RP[1].y)/2;
      this.zoom = Math.min(this.zoom,mw/(dx+1),mh/(dy+1));
      const bx = mw/this.zoom-dx, by = mh/this.zoom-dy;
      this.x = clamp(this.x, fx-bx, fx+bx);
      this.y = clamp(this.y, fy-by, fy+by);
    } else this.clampToArena(w);
  },
  // Don't pan far past the arena edge (wastes screen); center the axis if the view is larger than the arena.
  clampToArena(w) {
    const m = CONFIG.cam.edgeMargin, A = w.arena;
    const hw = V.W / 2 / this.zoom, hh = V.H / 2 / this.zoom;
    // Keep the entire upper lane below the score even in phone landscape.
    const above = Math.max(m, Math.min(98+V.safe.top,V.H*.31)/this.zoom);
    this.x = (hw * 2 >= A.w + 2 * m) ? A.cx : clamp(this.x, hw - m, A.w - hw + m);
    this.y = (hh * 2 >= A.h + above + m) ? (A.h+m-above)/2 : clamp(this.y, hh - above, A.h - hh + m);
  }
};

// Screen-space post effects: zoom blur (radial smear from a point) and a shock double-image.
// Both redraw the finished canvas onto itself for a few frames only; off on Low quality.

export const PostFx = {
  zb: 0, zx: 0, zy: 0, sh: 0, shx: 0, shy: 0, gl: 0,
  glitch(a) { if (Settings.reduceFlash) return; this.gl = Math.max(this.gl, a); },
  zoomBlur(a, wx, wy) { if (Settings.reduceFlash) a *= 0.4; if (a > this.zb) { this.zb = a; this.zx = wx; this.zy = wy; } },
  shock(a, nx, ny) { if (Settings.reduceFlash) return; if (a > this.sh) { this.sh = a; this.shx = nx; this.shy = ny; } },
  update(rdt) { this.zb = Math.max(0, this.zb - rdt * 2.6); this.sh = Math.max(0, this.sh - rdt * 7); this.gl = Math.max(0, this.gl - rdt * 4.5); Flares.update(rdt); },
  draw() {
    if (!QL.post || (this.zb < 0.02 && this.sh < 0.02 && this.gl < 0.02)) return;
    const cw = canvas.width, ch = canvas.height;
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    if (this.zb >= 0.02) {
      const cx = clamp(toSX(this.zx), 0, V.W) * V.dpr, cy = clamp(toSY(this.zy), 0, V.H) * V.dpr;
      for (let k = 1; k <= 2; k++) {
        const sc = 1 + 0.045 * k * this.zb;
        ctx.globalAlpha = (k === 1 ? 0.34 : 0.2) * Math.min(1, this.zb * 1.5);
        ctx.drawImage(canvas, cx - cx * sc, cy - cy * sc, cw * sc, ch * sc);
      }
    }
    if (this.sh >= 0.02) {
      const o = 14 * this.sh * V.dpr;
      ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = 0.45 * this.sh;
      ctx.drawImage(canvas, this.shx * o, this.shy * o);
    }
    if (this.gl >= 0.02) {                  // digital glitch: displaced horizontal slices + cyan/magenta scan bars
      const n = 4 + Math.round(this.gl * 7);
      for (let i = 0; i < n; i++) {
        const y = Math.random() * ch, h = (0.008 + Math.random() * 0.05) * ch, dx = (Math.random() - 0.5) * 2 * 46 * this.gl * V.dpr;
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
        ctx.drawImage(canvas, 0, y, cw, h, dx, y, cw, h);
        ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.3 * this.gl;
        ctx.fillStyle = i % 2 ? '#ff2bd6' : '#00e5ff'; ctx.fillRect(0, y, cw, Math.max(1, h * 0.1));
      }
    }
    ctx.restore();
  }
};
