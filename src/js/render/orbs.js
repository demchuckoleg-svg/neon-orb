import { CONFIG } from '../config.js';
import { TAU, clamp } from '../math.js';
import { ctx, world } from '../state.js';
import { RP, RT, V, clock } from './core.js';
import { QL } from './quality.js';
import { Settings } from './settings.js';
import { Sprites, glowAt, orbColor } from './colors.js';
import { IF, OS, PAL, PK_EMBER, PK_SHARD, PK_SPARK, Pool, RING_CIRCLE, RING_CRESCENT, TRN, _L, _R, easeOutBack, easeOutCubic, noise1 } from './particles.js';
import { Fx } from './fx.js';
import { inView } from './arena.js';

// ===================== /TECH LAYER =====================

// Afterburner: while boosted, a lime-white flame streams behind the orb.
export function drawAfterburners(w) {
  const z = RT.z, sc = z * V.dpr;
  ctx.globalCompositeOperation = 'lighter';
  for (const o of w.orbs) {
    if (!o.alive || o.boost <= 0) continue;
    const sp = Math.hypot(o.vx, o.vy); if (sp < 50) continue;
    const k = o.boost / 0.45, hx = o.vx / sp, hy = o.vy / sp, r = visualRadius(o);
    const L = r * (3.5 + 3 * Math.min(1.4, sp / o.stats.topSpeed)) * (0.85 + 0.15 * Math.sin(clock * 47));
    ctx.save(); ctx.translate(RP[o.id].x - hx * L * 0.55, RP[o.id].y - hy * L * 0.55); ctx.rotate(Math.atan2(hy, hx));
    ctx.scale(L / r, 0.85);
    glowAt('glow', CONFIG.colors.boost, 0, 0, r * 1.25, 0.75 * k, sc * L / r);
    glowAt('glow', '#ffffff', r * 0.3, 0, r * 0.7, 0.8 * k, sc * L / r);
    ctx.restore();
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

export function drawObstacles(w) {
  const K = CONFIG.colors, z = RT.z, sc = z * V.dpr;
  for (const p of w.pillars) {
    if (!inView(p.x, p.y, p.r * 3)) continue;
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU);
    ctx.fillStyle = '#0e1528'; ctx.fill();
    ctx.lineWidth = Math.max(5, 2.4 / z); ctx.strokeStyle = K.pillar; ctx.stroke();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.35; ctx.lineWidth = Math.max(2, 1 / z);
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 0.6, 0, TAU); ctx.stroke();
    if (p.flash > 0.01) {
      glowAt('glow', '#bff6ff', p.x, p.y, p.r * 2.8, p.flash * 0.9, sc);
      ctx.globalAlpha = p.flash * 0.85; ctx.fillStyle = '#e8fdff';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
    }
  }
  for (const m of w.monoliths) {
    if (!inView(m.x, m.y, m.w)) continue;
    ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(m.angle);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.fillStyle = '#160f29'; ctx.fillRect(-m.w / 2, -m.h / 2, m.w, m.h);
    ctx.lineWidth = Math.max(5, 2.4 / z); ctx.strokeStyle = K.monolith; ctx.strokeRect(-m.w / 2, -m.h / 2, m.w, m.h);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.4; ctx.lineWidth = Math.max(2, 1 / z);
    ctx.beginPath(); ctx.moveTo(-m.w / 2 + 14, 0); ctx.lineTo(m.w / 2 - 14, 0); ctx.stroke();
    if (m.flash > 0.01) {
      ctx.save(); ctx.scale(1, 0.35); glowAt('glow', '#ffd0ff', 0, 0, m.w * 0.8, m.flash * 0.9, sc); ctx.restore();
      ctx.globalAlpha = m.flash * 0.85; ctx.fillStyle = '#ffe6ff'; ctx.fillRect(-m.w / 2, -m.h / 2, m.w, m.h);
    }
    ctx.restore();
  }
  // ripples running around pillars / along monolith edges
  ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  for (const r of Fx.ripples) {
    if (!r.on || r.kind === 0 || r.kind === 3) continue;
    const t = 1 - r.life / r.max, a = 1 - t;
    if (r.kind === 1) {
      const p = r.ref, sw = t * Math.PI;
      ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = a; ctx.lineWidth = Math.max(7, 3.4 / z) * (1 - 0.5 * t);
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, r.u + sw - 0.4, r.u + sw + 0.4); ctx.stroke();
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, r.u - sw - 0.4, r.u - sw + 0.4); ctx.stroke();
      ctx.strokeStyle = r.color; ctx.globalAlpha = a * 0.55; ctx.lineWidth = Math.max(3, 1.6 / z);
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r + 6 + t * 80, 0, TAU); ctx.stroke();
    } else {
      const m = r.ref, hw = m.w / 2, hh = m.h / 2, dd = t * m.w * 1.2;
      const a0 = Math.max(-hw, r.u - dd), a1 = Math.min(hw, r.u + dd);
      ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(m.angle);
      ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = a; ctx.lineWidth = Math.max(6, 2.8 / z);
      ctx.beginPath(); ctx.moveTo(a0, -hh); ctx.lineTo(a1, -hh); ctx.moveTo(a0, hh); ctx.lineTo(a1, hh); ctx.stroke();
      glowAt('glow', '#ffd0ff', a0, 0, 46, a, sc); glowAt('glow', '#ffd0ff', a1, 0, 46, a, sc);
      ctx.restore();
    }
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

// Tapered additive ribbons. Outer = player color (gold in lockout, white right after a snap),
// inner = white-hot core whose strength rises with speed. Segments never bridge a break.
export function drawTrails(w) {
  const LOCK = CONFIG.colors.lockout;
  ctx.globalCompositeOperation = 'lighter';
  for (let id = 0; id < 2; id++) {
    const tr = Fx.trails[id], o = w.orbs[id], n = tr.n;
    if (n < 2) continue;
    const r = visualRadius(o), col = orbColor(id);
    for (let i = 0; i < n; i++) {
      const k = (tr.head + i) % TRN;
      const kp = (tr.head + Math.max(0, i - 1)) % TRN, kn = (tr.head + Math.min(n - 1, i + 1)) % TRN;
      let ax = tr.x[kp], ay = tr.y[kp], bx = tr.x[kn], by = tr.y[kn];
      if (tr.f[k] & 4) { ax = tr.x[k]; ay = tr.y[k]; }
      if (i + 1 < n && (tr.f[kn] & 4)) { bx = tr.x[k]; by = tr.y[k]; }
      let dx = bx - ax, dy = by - ay;
      const dl = Math.hypot(dx, dy);
      if (dl < 1e-4) { dx = 1; dy = 0; } else { dx /= dl; dy /= dl; }
      const pos = i / (n - 1);
      const hw = r * (0.1 + 0.86 * pos) * ((tr.f[k] & 2) ? 1.3 : 1);
      _L[2 * i] = tr.x[k] - dy * hw; _L[2 * i + 1] = tr.y[k] + dx * hw;
      _R[2 * i] = tr.x[k] + dy * hw; _R[2 * i + 1] = tr.y[k] - dx * hw;
    }
    for (let pass = 0; pass < 2; pass++) {
      const sh = pass === 0 ? 1 : 0.32;
      let lastFill = '';
      for (let i = 0; i < n - 1; i++) {
        const k0 = (tr.head + i) % TRN, k1 = (tr.head + i + 1) % TRN;
        const f = tr.f[k1];
        if (f & 4) continue;
        const pos = (i + 1) / (n - 1), s = tr.s[k1];
        let a, c;
        if (pass === 0) { c = (f & 2) ? '#ffffff' : (f & 1) ? LOCK : col; a = pos * (0.36 + 0.26 * Math.min(1, s)); }
        else {
          c = (f & 1) ? '#fff2cc' : '#ffffff';
          a = pos * pos * clamp((s - 0.25) * 0.95, 0, 0.75) + ((f & 2) ? 0.45 * pos : 0);
          if (a < 0.01) continue;
        }
        if (c !== lastFill) { ctx.fillStyle = c; lastFill = c; }
        ctx.globalAlpha = a;
        const c0x = tr.x[k0], c0y = tr.y[k0], c1x = tr.x[k1], c1y = tr.y[k1];
        ctx.beginPath();
        ctx.moveTo(c0x + (_L[2 * i] - c0x) * sh, c0y + (_L[2 * i + 1] - c0y) * sh);
        ctx.lineTo(c1x + (_L[2 * i + 2] - c1x) * sh, c1y + (_L[2 * i + 3] - c1y) * sh);
        ctx.lineTo(c1x + (_R[2 * i + 2] - c1x) * sh, c1y + (_R[2 * i + 3] - c1y) * sh);
        ctx.lineTo(c0x + (_R[2 * i] - c0x) * sh, c0y + (_R[2 * i + 1] - c0y) * sh);
        ctx.closePath(); ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

export function drawGhosts() {
  const z = RT.z, sc = z * V.dpr;
  ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const g of Fx.ghosts) {
    if (!g.on) continue;
    const t = 1 - g.life / g.max;
    if (g.kind === 0) {                                       // snap afterimage + kick chevron
      const a = (1 - t) * 0.85, rr = g.r * (1 + 0.5 * t);
      ctx.save(); ctx.translate(g.x, g.y); ctx.rotate(g.ang); ctx.scale(1.3, 0.85);
      glowAt('glow', g.color, 0, 0, rr * 2.6, a * 0.6, sc);
      ctx.globalAlpha = a; ctx.strokeStyle = g.color; ctx.lineWidth = Math.max(2, 2.6 / z);
      ctx.beginPath(); ctx.arc(0, 0, rr, 0, TAU); ctx.stroke();
      ctx.globalAlpha = a * 0.3; ctx.fillStyle = g.color; ctx.fill();
      ctx.restore();
      const L = g.r * 0.9, d = g.r * (1.7 + 1.4 * t), cx = g.x + g.hx * d, cy = g.y + g.hy * d, px = -g.hy, py = g.hx;
      ctx.globalAlpha = a; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(2.5, 2.4 / z);
      ctx.beginPath();
      ctx.moveTo(cx - g.hx * L + px * L, cy - g.hy * L + py * L); ctx.lineTo(cx, cy); ctx.lineTo(cx - g.hx * L - px * L, cy - g.hy * L - py * L);
      ctx.stroke();
    } else {                                                  // ring-out: orb streaks deep into the rift
      const e = easeOutCubic(Math.min(1, t * 1.5)), dist = g.travel * e;
      const hx = Math.cos(g.ang), hy = Math.sin(g.ang), px = g.x + hx * dist, py = g.y + hy * dist;
      const rr = g.r * (1 - 0.7 * t), a = 1 - t * t, nx = -hy, ny = hx;
      ctx.fillStyle = g.color; ctx.globalAlpha = a * 0.75;
      ctx.beginPath();
      ctx.moveTo(g.x + nx * rr * 0.15, g.y + ny * rr * 0.15); ctx.lineTo(px + nx * rr, py + ny * rr);
      ctx.lineTo(px - nx * rr, py - ny * rr); ctx.lineTo(g.x - nx * rr * 0.15, g.y - ny * rr * 0.15); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.globalAlpha = a * 0.85;
      ctx.beginPath();
      ctx.moveTo(g.x, g.y); ctx.lineTo(px + nx * rr * 0.35, py + ny * rr * 0.35); ctx.lineTo(px - nx * rr * 0.35, py - ny * rr * 0.35); ctx.closePath(); ctx.fill();
      glowAt('glow', g.color, px, py, rr * 3.6, a, sc);
      glowAt('core', g.color, px, py, rr * 1.2, a, sc);
    }
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

export function visualRadius(o) { return Math.max(o.r, CONFIG.cam.minOrbPx / V.zoom); }

// Crack polylines (unit space) used for Critical / Shatter visuals
const CRACKS = [[[0, 0], [0.35, -0.2], [0.55, 0.05], [0.98, -0.15]], [[0, 0], [-0.3, 0.3], [-0.6, 0.25], [-0.95, 0.5]],
  [[0, 0], [0.1, 0.45], [0.35, 0.6], [0.42, 0.98]], [[0, 0], [-0.15, -0.4], [-0.5, -0.55], [-0.58, -0.95]],
  [[0.1, 0.45], [-0.25, 0.7], [-0.3, 0.98]], [[0.35, -0.2], [0.45, -0.6], [0.7, -0.8]]];
function crackPath(n, r) {
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const c = CRACKS[i];
    ctx.moveTo(c[0][0] * r, c[0][1] * r);
    for (let j = 1; j < c.length; j++) ctx.lineTo(c[j][0] * r, c[j][1] * r);
  }
}

// Layered orb: halo -> shaded body -> rim -> energy swirl -> white-hot core -> cracks/fractures.
export function drawOrb(o) {
  if (!o.alive) return;
  const id = o.id, s = OS[id], pos = RP[id], col = orbColor(id), K = CONFIG.colors, C = CONFIG.combat;
  const z = RT.z, sc = z * V.dpr;
  const spd = Math.hypot(o.vx, o.vy), sr = Math.min(1.3, spd / Math.max(1, o.stats.topSpeed)), r = visualRadius(o);
  const stretch = 1 + Math.min(0.45, (spd / 1800) * 0.42);
  const ang = spd > 10 ? Math.atan2(o.vy, o.vx) : 0;
  const sq = o.squash, wob = sq > 0 ? sq * Math.cos((1 - sq) * 9) : 0;       // squash then jelly rebound
  const sx = stretch * (1 - 0.32 * wob), sy = (1 / Math.sqrt(stretch)) * (1 + 0.26 * wob);
  const locked = o.lockoutTimer > 0, shat = o.shattered;
  const crit = !shat && o.integrity < C.integrityLow, mid = !shat && !crit && o.integrity < C.integrityHigh;
  const calm = Settings.reduceFlash;
  let haloK = 1, bodyA = 1, coreK = 1;
  if (mid) haloK = 0.84 + 0.16 * noise1(clock * 9 + id * 5);
  else if (crit) { haloK = 0.72 + 0.28 * noise1(clock * 15 + id * 5); bodyA = 0.94; }
  else if (shat) {
    const fl = calm ? 0.5 + 0.5 * Math.sin(clock * 6) : (noise1(clock * 29 + id) > -0.15 ? 1 : 0.4);
    coreK = 0.8 + 0.4 * fl; haloK = 0.6 + 0.4 * fl; bodyA = 0.42;
  }
  if (shat) {
    const pp = calm ? 0.5 + 0.5 * Math.sin(clock * 4) : (clock * 2.2) % 1;
    ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = '#ff4d6d';
    ctx.globalAlpha = calm ? 0.5 : 0.85 * (1 - pp); ctx.lineWidth = 2.5 / z;
    ctx.beginPath(); ctx.arc(pos.x, pos.y, r * (1.5 + (calm ? 0.3 : 1.3 * pp)), 0, TAU); ctx.stroke();
  }
  ctx.save();
  ctx.translate(pos.x, pos.y); ctx.rotate(ang); ctx.scale(sx, sy);
  ctx.globalCompositeOperation = 'lighter';
  glowAt('glow', col, 0, 0, r * 3.9, (0.62 + 0.25 * Math.min(1, sr) + 0.45 * o.flash + 0.5 * s.win) * haloK, sc);
  if (locked) glowAt('glow', K.lockout, 0, 0, r * 2.2, 0.32, sc);
  if (shat) glowAt('glow', '#ff2d55', 0, 0, r * 2.7, 0.4 * haloK, sc);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = bodyA;
  ctx.drawImage(Sprites.get('body', col, r * 2 * sc), -r, -r, r * 2, r * 2);
  ctx.globalAlpha = 1;
  ctx.lineWidth = Math.max(r * 0.15, 1.6 / z);
  ctx.strokeStyle = locked ? K.lockout : col;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.94, 0, TAU); ctx.stroke();
  // inner energy swirl, spinning faster with speed
  ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = 0.42 + 0.38 * Math.min(1, sr);
  ctx.lineWidth = Math.max(r * 0.11, 0.9 / z);
  ctx.beginPath();
  for (let k = 0; k < 3; k++) { const a0 = s.spin + k * TAU / 3; ctx.moveTo(Math.cos(a0) * r * 0.62, Math.sin(a0) * r * 0.62); ctx.arc(0, 0, r * 0.62, a0, a0 + 1.25); }
  ctx.stroke();
  ctx.strokeStyle = col; ctx.globalAlpha = 0.75;
  ctx.beginPath();
  for (let k = 0; k < 2; k++) { const a0 = -s.spin * 1.6 + k * Math.PI; ctx.moveTo(Math.cos(a0) * r * 0.36, Math.sin(a0) * r * 0.36); ctx.arc(0, 0, r * 0.36, a0, a0 + 1.6); }
  ctx.stroke();
  glowAt('core', col, 0, 0, r * (shat ? 1.1 : 0.8) * coreK, Math.min(1, coreK), sc);
  if (o.flash > 0.02) glowAt('glow', '#ffffff', 0, 0, r * 1.9, o.flash, sc);
  // cracks (critical) / glowing fracture lines (shatter state), in a slowly rolling frame
  if (crit || shat) {
    ctx.rotate(s.roll - ang);
    if (shat) {
      crackPath(6, r * 1.04);
      ctx.strokeStyle = '#ff3d6a'; ctx.globalAlpha = 0.65 * haloK; ctx.lineWidth = r * 0.26; ctx.stroke();
      ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = 0.95; ctx.lineWidth = Math.max(r * 0.08, 0.9 / z); ctx.stroke();
    } else {
      crackPath(o.integrity < C.integrityLow / 2 ? 4 : 2, r * 0.97);
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = 'rgba(20,4,12,0.9)'; ctx.globalAlpha = 1; ctx.lineWidth = Math.max(r * 0.12, 1.3 / z); ctx.stroke();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#ffc4d0'; ctx.globalAlpha = 0.6; ctx.lineWidth = Math.max(r * 0.035, 0.5 / z); ctx.stroke();
    }
  }
  ctx.restore();
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

function drawParticles() {
  const z = RT.z, sc = z * V.dpr, inv = 1 / z;
  ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  let lastC = -1;
  for (let i = 0; i < Pool.n; i++) {
    const k = Pool.kind[i];
    if (k === PK_SHARD) continue;
    const a = Pool.life[i] / Pool.max[i];
    if (k === PK_SPARK) {
      const vx = Pool.vx[i], vy = Pool.vy[i], sp = Math.hypot(vx, vy);
      let L = sp * 0.024;
      if (L < 3 * inv) L = 3 * inv; if (L > 120) L = 120;
      const ux = sp > 1 ? vx / sp : 1, uy = sp > 1 ? vy / sp : 0;
      if (Pool.col[i] !== lastC) { lastC = Pool.col[i]; ctx.strokeStyle = PAL[lastC]; }
      ctx.globalAlpha = a; ctx.lineWidth = Pool.size[i] * inv * (0.45 + 0.55 * a);
      ctx.beginPath(); ctx.moveTo(Pool.x[i], Pool.y[i]); ctx.lineTo(Pool.x[i] - ux * L, Pool.y[i] - uy * L); ctx.stroke();
    } else {
      const fl = k === PK_EMBER ? 0.6 + 0.4 * Math.sin(clock * 40 + i) : 1;
      glowAt('glow', PAL[Pool.col[i]], Pool.x[i], Pool.y[i], Pool.size[i] * 2.4 * inv, a * fl, sc);
    }
  }
  // shards: solid tumbling triangles (+ a small glow on High)
  for (let pass = 0; pass < 2; pass++) {
    if (pass === 1 && !QL.shardGlow) break;
    ctx.globalCompositeOperation = pass === 0 ? 'source-over' : 'lighter';
    for (let i = 0; i < Pool.n; i++) {
      if (Pool.kind[i] !== PK_SHARD) continue;
      const a = Pool.life[i] / Pool.max[i], s = Pool.size[i], x = Pool.x[i], y = Pool.y[i], rt = Pool.rot[i], c = PAL[Pool.col[i]];
      if (pass === 0) {
        ctx.globalAlpha = Math.min(1, a * 1.4); ctx.fillStyle = c;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(rt) * s, y + Math.sin(rt) * s);
        ctx.lineTo(x + Math.cos(rt + 2.3) * s * 0.55, y + Math.sin(rt + 2.3) * s * 0.55);
        ctx.lineTo(x + Math.cos(rt - 2.5) * s * 0.75, y + Math.sin(rt - 2.5) * s * 0.75);
        ctx.closePath(); ctx.fill();
      } else glowAt('glow', c, x, y, s * 2.2, a * 0.5, sc);
    }
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

const _fonts = {};
export const SANS = '-apple-system, "Segoe UI", Roboto, sans-serif', MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
export function fontPx(weight, px, fam) { const k = weight + '|' + Math.round(px * 4) + (fam ? 'm' : ''); return _fonts[k] || (_fonts[k] = `${weight} ${Math.round(px * 4) / 4}px ${fam || SANS}`); }

export function drawFx() {
  const z = RT.z, sc = z * V.dpr;
  ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  for (const b of Fx.blooms) {
    if (!b.on) continue;
    const t = 1 - b.life / b.max, rr = b.r1 * (0.35 + 0.65 * easeOutCubic(t)), a = (1 - t) * (1 - t);
    glowAt('glow', b.color, b.x, b.y, rr, a, sc);
    if (b.core) { glowAt('glow', b.color, b.x, b.y, rr * 0.45, a, sc); glowAt('core', b.color, b.x, b.y, rr * 0.3, a, sc); }
  }
  for (const r of Fx.rings) {
    if (!r.on || r.delay > 0) continue;
    const t = 1 - r.life / r.max, rad = r.r0 + (r.r1 - r.r0) * easeOutCubic(t), a = Math.pow(1 - t, 1.4);
    const lw = r.width * (1 - 0.6 * t) / z;
    ctx.strokeStyle = r.color;
    if (r.kind === RING_CIRCLE) {
      ctx.globalAlpha = a; ctx.lineWidth = lw;
      ctx.beginPath(); ctx.arc(r.x, r.y, rad, 0, TAU); ctx.stroke();
    } else if (r.kind === RING_CRESCENT) {
      const cx = r.x + r.nx * rad * 0.35, cy = r.y + r.ny * rad * 0.35, an = Math.atan2(r.ny, r.nx);
      ctx.globalAlpha = a * 0.3; ctx.lineWidth = lw * 0.7;
      ctx.beginPath(); ctx.arc(cx, cy, rad, 0, TAU); ctx.stroke();
      ctx.globalAlpha = a; ctx.lineWidth = lw * 1.8;
      ctx.beginPath(); ctx.arc(cx, cy, rad, an - 1.05, an + 1.05); ctx.stroke();
    } else {
      const an = Math.atan2(r.ny, r.nx);
      ctx.globalAlpha = a; ctx.lineWidth = lw;
      ctx.beginPath(); ctx.arc(r.x, r.y, rad, an + Math.PI / 2, an + Math.PI * 1.5); ctx.stroke();
      ctx.strokeStyle = r.color2;
      ctx.beginPath(); ctx.arc(r.x, r.y, rad, an - Math.PI / 2, an + Math.PI / 2); ctx.stroke();
    }
  }
  drawParticles();
  ctx.globalCompositeOperation = 'lighter';
  for (const b of Fx.beams) {                                  // ring-out light column
    if (!b.on) continue;
    const age = b.max - b.life, t = 1 - b.life / b.max, grow = easeOutCubic(Math.min(1, age / 0.2));
    const H = 1700 * grow, bw = b.w * (1 - 0.65 * t), a = Math.pow(1 - t, 1.3), D = world.map.riftDepth;
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(Math.atan2(b.ix, -b.iy));   // local -y = (ix,iy) = into the arena
    ctx.globalAlpha = a; ctx.drawImage(Sprites.get('stripV', b.color, 128), -bw / 2, -H, bw, H);
    ctx.globalAlpha = a * 0.9; ctx.drawImage(Sprites.get('stripV', '#ffffff', 128), -bw * 0.14, -H, bw * 0.28, H);
    ctx.scale(1, 0.45); glowAt('glow', '#ffffff', 0, D * 0.4 / 0.45, bw * 0.9, a, sc);
    ctx.restore();
    glowAt('glow', '#ffffff', b.x, b.y, bw * 0.8, a, sc);
    glowAt('glow', b.color, b.x, b.y, bw * 1.5, a, sc);
  }
  // floating damage pops (scale-in with overshoot, dark outline + colored rim)
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  for (const t of Fx.texts) {
    if (!t.on || IF.on && IF.t<IF.dur*.5) continue;
    const age = t.max - t.life, pop = age < 0.16 ? Math.max(0.01, easeOutBack(age / 0.16, 2.8)) : 1;
    const a = t.life < 0.25 ? t.life / 0.25 : 1, px = t.size / z;
    ctx.save(); ctx.translate(t.x, t.y); ctx.scale(pop, pop);
    if (t.glow) { ctx.globalCompositeOperation = 'lighter'; ctx.save(); ctx.scale(1.6, 0.8); glowAt('glow', t.glow, 0, 0, px * 1.2, 0.5 * a, sc); ctx.restore(); }
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = a;
    ctx.font = fontPx(900, px);
    ctx.lineWidth = px * 0.3; ctx.strokeStyle = 'rgba(4,6,12,0.92)'; ctx.strokeText(t.text, 0, 0);
    ctx.lineWidth = px * 0.13; ctx.strokeStyle = t.stroke; ctx.strokeText(t.text, 0, 0);
    ctx.fillStyle = t.fill; ctx.fillText(t.text, 0, 0);
    ctx.restore();
  }
  ctx.textBaseline = 'alphabetic';
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
