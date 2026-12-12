import { CONFIG } from '../config.js';
import { TAU, clamp } from '../math.js';
import { canvas, ctx } from '../state.js';
import { RP, RT, V, clock } from './core.js';
import { QL } from './quality.js';
import { Settings } from './settings.js';
import { glowAt, makeCanvas, orbColor } from './colors.js';
import { NODASH, OS } from './particles.js';
import { Cam } from './camera.js';
import { VR, inView } from './arena.js';
import { visualRadius } from './orbs.js';

// ===================== TECH / NEON LAYER =====================
// Bloom: downsample the frame, square it (crushes the dark floor, keeps neon), add it back blurred.
export const Bloom = {
  a: null, ga: null, b: null, gb: null, f: 0, fresh: true,
  draw() {
    if (!QL.bloom) return;
    const cw = canvas.width, ch = canvas.height;
    const aw = Math.max(16, Math.round(cw / 6)), ah = Math.max(16, Math.round(ch / 6));
    const bw = Math.max(8, Math.round(aw / 4)), bh = Math.max(8, Math.round(ah / 4));
    if (!this.a || this.a.width !== aw || this.a.height !== ah) {
      this.a = makeCanvas(aw, ah); this.ga = this.a.getContext('2d');
      this.b = makeCanvas(bw, bh); this.gb = this.b.getContext('2d'); this.fresh = true;
    }
    const ga = this.ga, gb = this.gb;
    this.f = (this.f + 1) | 0;
    if (this.f & 1 || this.fresh) {                     // refresh the glow source every other frame
    this.fresh = false;
    ga.globalCompositeOperation = 'copy'; ga.globalAlpha = 1; ga.drawImage(canvas, 0, 0, aw, ah);
    ga.globalCompositeOperation = 'multiply'; ga.drawImage(this.a, 0, 0);
    gb.globalCompositeOperation = 'copy'; gb.drawImage(this.a, 0, 0, bw, bh);
    ga.globalCompositeOperation = 'lighter'; ga.drawImage(this.b, 0, 0, aw, ah);   // wide + tight glow in one small layer
    }
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.62 * QL.bloom; ctx.drawImage(this.a, 0, 0, cw, ch);       // ...so only one full-screen pass
    ctx.restore();
  }
};

// Anamorphic lens flares: screen-horizontal light streaks on impacts.
export const Flares = {
  list: [],
  add(x, y, size, color, life) { if (this.list.length > 24) this.list.shift(); this.list.push({ x, y, s: size, c: color, life, max: life }); },
  update(dt) { for (let i = this.list.length - 1; i >= 0; i--) if ((this.list[i].life -= dt) <= 0) this.list.splice(i, 1); },
  draw() {
    if (!this.list.length) return;
    const sc = RT.z * V.dpr;
    ctx.globalCompositeOperation = 'lighter';
    for (const f of this.list) {
      const k = f.life / f.max, e = k * k;
      ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(-Cam.rot);
      ctx.save(); ctx.scale(10, 1); glowAt('glow', f.c, 0, 0, f.s * (0.6 + 0.5 * k), e * 0.95, sc * 10); ctx.restore();
      ctx.save(); ctx.scale(16, 0.5); glowAt('glow', '#ffffff', 0, 0, f.s * 0.5, e * 0.8, sc * 16); ctx.restore();
      ctx.save(); ctx.scale(0.6, 5); glowAt('glow', f.c, 0, 0, f.s * 0.6, e * 0.45, sc * 5); ctx.restore();
      glowAt('glow', '#ffffff', 0, 0, f.s * 0.7, e, sc);
      ctx.restore();
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
};

// Scan sweep: a cyan band rolls down the arena floor every few seconds.
function drawScanSweep(w) {
  if (!QL.tech) return;
  const A = w.arena, per = 6.5, ph = (clock % per) / per;
  if (ph > 0.6) return;
  const y = -300 + (ph / 0.6) * (A.h + 600);
  const x0 = Math.max(0, VR.x0), x1 = Math.min(A.w, VR.x1);
  if (y + 60 < VR.y0 || y - 420 > VR.y1 || x1 <= x0) return;
  const g = ctx.createLinearGradient(0, y - 420, 0, y + 30);
  g.addColorStop(0, 'rgba(0,229,255,0)'); g.addColorStop(0.8, 'rgba(0,229,255,0.07)');
  g.addColorStop(0.985, 'rgba(190,250,255,0.28)'); g.addColorStop(1, 'rgba(190,250,255,0)');
  ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 1; ctx.fillStyle = g;
  ctx.fillRect(x0, Math.max(0, y - 420), x1 - x0, Math.min(A.h, y + 30) - Math.max(0, y - 420));
  ctx.globalCompositeOperation = 'source-over';
}

// Data flow: dashes of light streaming along walls; rotating dashed collars on pillars.
function drawTechOverlay(w) {
  if (!QL.tech) return;
  const z = RT.z, K = CONFIG.colors;
  ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'butt';
  ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = 0.6; ctx.lineWidth = Math.max(3, 1.3 / z);
  ctx.setLineDash([46, 170]); ctx.lineDashOffset = -clock * 700;
  ctx.beginPath();
  for (const s of w.walls) { ctx.moveTo(s.ax, s.ay); ctx.lineTo(s.bx, s.by); }
  ctx.stroke();
  let i = 0;
  for (const p of w.pillars) {
    i++;
    if (!inView(p.x, p.y, p.r * 2)) continue;
    const R = p.r * 1.34 + 10;
    ctx.setLineDash([R * 0.42, R * 0.3]); ctx.lineDashOffset = clock * 60 * (i % 2 ? 1 : -1);
    ctx.strokeStyle = K.pillar; ctx.globalAlpha = 0.5; ctx.lineWidth = Math.max(4, 1.6 / z);
    ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, TAU); ctx.stroke();
    ctx.setLineDash(NODASH);
    ctx.globalAlpha = 0.7; ctx.lineWidth = Math.max(3, 1.2 / z);
    ctx.beginPath();
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; ctx.moveTo(p.x + Math.cos(a) * (R + 8), p.y + Math.sin(a) * (R + 8)); ctx.lineTo(p.x + Math.cos(a) * (R + 30), p.y + Math.sin(a) * (R + 30)); }
    ctx.stroke();
  }
  ctx.setLineDash(NODASH); ctx.lineDashOffset = 0;
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

// Orb targeting ring (segmented, spins with speed, heading notch) + lock-on brackets on the opponent.
export function drawOrbTech(w) {
  const z = RT.z, tdt = clamp(clock - (drawOrbTech.t || clock), 0, 0.1);
  drawOrbTech.t = clock;
  ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'butt';
  for (const o of w.orbs) {
    if (!o.alive) continue;
    const pos = RP[o.id], r = visualRadius(o), col = orbColor(o.id);
    const sp = Math.hypot(o.vx, o.vy), sr = sp / o.stats.topSpeed, over = sr > 1.02;

    const C = CONFIG.combat, s = OS[o.id], calm = Settings.reduceFlash;
    // Rebound Return, two stages: dim amber while the lockout still blocks it, then a bright cyan/gold
    // pulse on the exact frame prog >= reboundCancelAt (the flick will be accepted from now on).
    if (o.rebound > 0 && !o.armed) {
      const k = o.rebound / C.reboundWindow;
      const prog = (o.lockoutTimer > 0 && o.lockoutDur > 0) ? 1 - o.lockoutTimer / o.lockoutDur : 1;
      const ready = prog >= C.reboundCancelAt, rr = r * (1.25 + 1.6 * k);
      if (ready && !s.rbReady) s.rbPop = 1;
      s.rbReady = ready;
      if (!ready) {
        ctx.strokeStyle = '#c98a2a'; ctx.globalAlpha = 0.45 * k; ctx.lineWidth = Math.max(2, 1.2 / z);
        ctx.setLineDash([Math.max(6, 4 / z), Math.max(6, 4 / z)]);
        ctx.beginPath(); ctx.arc(pos.x, pos.y, rr, 0, TAU); ctx.stroke(); ctx.setLineDash(NODASH);
        // lockout progress toward the cancel point
        ctx.globalAlpha = 0.7; ctx.lineWidth = Math.max(3, 2 / z);
        ctx.beginPath(); ctx.arc(pos.x, pos.y, rr, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(prog / C.reboundCancelAt, 0, 1)); ctx.stroke();
      } else {
        const pulse = calm ? 0.8 : 0.75 + 0.25 * Math.sin(clock * 38);
        ctx.strokeStyle = CONFIG.colors.chain; ctx.globalAlpha = 0.9 * pulse; ctx.lineWidth = Math.max(4, 2.6 / z);
        ctx.beginPath(); ctx.arc(pos.x, pos.y, rr, 0, TAU); ctx.stroke();
        ctx.strokeStyle = '#7ff4ff'; ctx.globalAlpha = 0.85 * pulse; ctx.lineWidth = Math.max(2, 1.2 / z);
        ctx.beginPath(); ctx.arc(pos.x, pos.y, rr + Math.max(5, 3 / z), 0, TAU); ctx.stroke();
        if (s.rbPop > 0.01) glowAt('glow', '#bff6ff', pos.x, pos.y, rr * 1.5, 0.55 * s.rbPop, z * V.dpr);
      }
    } else s.rbReady = false;
    if (s.rbPop > 0) s.rbPop = Math.max(0, s.rbPop - tdt * 7);

    // Snap cooldown recovery arc: a thin arc that fills while Air-Kick / Rail-Kick recharges, then a
    // short tick when it's ready again. Lime while riding a rail (a reverse flick there = Rail-Kick).
    const cdMax = o.stats.snapCooldown || 0.4;
    if (o.snapCooldown > 0) {
      const f = 1 - o.snapCooldown / cdMax, cr = r * 1.55;
      ctx.strokeStyle = col; ctx.globalAlpha = 0.16; ctx.lineWidth = Math.max(2, 1.2 / z);
      ctx.beginPath(); ctx.arc(pos.x, pos.y, cr, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 0.55; ctx.lineWidth = Math.max(3, 1.8 / z);
      ctx.beginPath(); ctx.arc(pos.x, pos.y, cr, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(f, 0, 1)); ctx.stroke();
      s.cdPop = 1;
    } else if (s.cdPop > 0) {
      ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = 0.6 * s.cdPop; ctx.lineWidth = Math.max(3, 2 / z);
      ctx.beginPath(); ctx.arc(pos.x, pos.y, r * (1.55 + 0.25 * (1 - s.cdPop)), 0, TAU); ctx.stroke();
      s.cdPop = Math.max(0, s.cdPop - tdt * 5.5);
    }
    if (o.snapCooldown <= 0 && o.grinding > 0 && sp > CONFIG.move.snapMinSpeed && o.lockoutTimer <= 0) {
      ctx.strokeStyle = CONFIG.colors.rail; ctx.globalAlpha = calm ? 0.55 : 0.45 + 0.2 * Math.sin(clock * 20);
      ctx.lineWidth = Math.max(3, 1.8 / z);
      const ha = Math.atan2(-o.vy, -o.vx);                    // notch on the reverse side = "kick back this way"
      ctx.beginPath(); ctx.arc(pos.x, pos.y, r * 1.55, ha - 0.5, ha + 0.5); ctx.stroke();
    }

    // Active Rebound chain: orbiting gold pips around the orb (one per chain link)
    if (o.chain > 0 && w.t - o.lastHitAt < 1.2) {
      const pips = Math.min(o.chain, 4), pr = r * 1.85;
      ctx.fillStyle = CONFIG.colors.chain; ctx.globalAlpha = 0.9;
      for (let p = 0; p < pips; p++) {
        const a = clock * 4.5 + (p / pips) * TAU;
        ctx.beginPath(); ctx.arc(pos.x + Math.cos(a) * pr, pos.y + Math.sin(a) * pr, Math.max(4, 2.6 / z), 0, TAU); ctx.fill();
      }
    }
  }

  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
