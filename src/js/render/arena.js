import { CONFIG } from '../config.js';
import { TAU, clamp } from '../math.js';
import { railU } from '../sim/surfaces.js';
import { ctx } from '../state.js';
import { RP, RT, V, clock } from './core.js';
import { QL } from './quality.js';
import { Settings } from './settings.js';
import { Sprites, glowAt, orbColor } from './colors.js';
import { DASH, NODASH, RiftFx } from './particles.js';
import { Fx } from './fx.js';
import { Cam } from './camera.js';
import { drawStage } from './stage.js';
import { visualRadius } from './orbs.js';

// ---- Render functions ---------------------------------------------------------
export function drawArena(w) {
  drawStage(w);
  const K = CONFIG.colors, z = RT.z, sc = z * V.dpr;
  ctx.globalCompositeOperation = 'lighter';
  if (QL.lightPool) {                                          // light pool under each orb
    for (const o of w.orbs) {
      if (!o.alive) continue;
      const sp = Math.min(1, Math.hypot(o.vx, o.vy) / o.stats.topSpeed);
      glowAt('glow', orbColor(o.id), RP[o.id].x, RP[o.id].y, visualRadius(o) * 8.5, 0.12 + 0.08 * sp, sc);
    }
  }
  // wall neon: colored tube + hot white core (baked halo lives in the stage layer)
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.lineCap = 'round';
  ctx.beginPath();
  for (const s of w.walls) { ctx.moveTo(s.ax, s.ay); ctx.lineTo(s.bx, s.by); }
  ctx.strokeStyle = K.wall; ctx.lineWidth = Math.max(9, 3.4 / z); ctx.stroke();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = '#e9fdff'; ctx.globalAlpha = 0.7; ctx.lineWidth = Math.max(2.5, 1.1 / z); ctx.stroke();
  for (const s of w.walls) {
    if (s.flash <= 0.01) continue;
    ctx.globalAlpha = s.flash * 0.9; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(14, 6 / z);
    ctx.beginPath(); ctx.moveTo(s.ax, s.ay); ctx.lineTo(s.bx, s.by); ctx.stroke();
  }
  // occasional light pulses travelling along each wall
  for (let i = 0; i < w.walls.length; i++) {
    const s = w.walls[i], per = 3.4 + (i % 3) * 1.5, ph = ((clock / per) + i * 0.37) % 1;
    if (ph > 0.5) continue;
    const q = ph / 0.5, u = (i % 2 ? q : 1 - q) * s.len, a = Math.sin(Math.PI * q);
    ctx.save(); ctx.translate(s.ax + s.dx * u, s.ay + s.dy * u); ctx.rotate(Math.atan2(s.dy, s.dx)); ctx.scale(4, 1);
    glowAt('glow', '#c9fbff', 0, 0, 30, 0.8 * a, sc * 2);
    ctx.restore();
  }
  // impact ripples racing along walls
  for (const r of Fx.ripples) {
    if (!r.on || r.kind !== 0) continue;
    const s = r.ref, t = 1 - r.life / r.max, a = (1 - t) * (1 - t), d = t * 1300;
    const u0 = Math.max(0, r.u - d), u1 = Math.min(s.len, r.u + d);
    ctx.globalAlpha = a * 0.7; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(8, 4 / z) * (1 - 0.6 * t);
    ctx.beginPath(); ctx.moveTo(s.ax + s.dx * u0, s.ay + s.dy * u0); ctx.lineTo(s.ax + s.dx * u1, s.ay + s.dy * u1); ctx.stroke();
    const ang = Math.atan2(s.dy, s.dx);
    for (let k = 0; k < 2; k++) {
      const u = k ? u1 : u0;
      ctx.save(); ctx.translate(s.ax + s.dx * u, s.ay + s.dy * u); ctx.rotate(ang); ctx.scale(3, 1);
      glowAt('glow', '#e6fdff', 0, 0, 34, a, sc * 2); ctx.restore();
    }
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

export function drawRifts(w) {
  const RC = CONFIG.colors.rift, z = RT.z, sc = z * V.dpr;
  for (let i = 0; i < w.rifts.length; i++) {
    const r = w.rifts[i], st = RiftFx[i] || { danger: 0, flare: 0 };
    const d = st.danger, f = st.flare, W = r.width, D = r.depth;
    const pulse = 0.5 + 0.5 * Math.sin(clock * (3 + 6 * d) + i);
    ctx.save();
    ctx.translate(r.mx, r.my); ctx.rotate(Math.atan2(r.ix, -r.iy));     // local +y = outward, pocket = y in [0, D]
    ctx.globalCompositeOperation = 'lighter';
    // glow spilling from the mouth onto the arena floor
    const spill = 240 + 200 * d + 220 * f;
    ctx.globalAlpha = Math.min(1, 0.2 + 0.14 * pulse + 0.55 * d + 0.7 * f);
    ctx.drawImage(Sprites.get('stripV', RC, 64), -W / 2, -spill, W, spill);
    // swirling energy inside the pocket
    ctx.save();
    ctx.beginPath(); ctx.rect(-W / 2, 0, W, D + 2); ctx.clip();
    ctx.save(); ctx.translate(0, D * 0.55); ctx.scale(1, D * 1.5 / W);
    glowAt('glow', RC, 0, 0, W * 0.6, 0.5 + 0.4 * d + 0.7 * f, sc);
    if (f > 0.05) glowAt('glow', '#ffffff', 0, 0, W * 0.45, f * 0.9, sc);
    ctx.restore();
    ctx.lineCap = 'round';
    const spd = 1.2 + 4 * d + 5 * f;
    for (let k = 0; k < 4; k++) {
      const ph = clock * spd * (k % 2 ? -1 : 1) * (1 + k * 0.25) + k * 1.7;
      ctx.globalAlpha = Math.min(1, 0.3 + 0.4 * d + 0.6 * f);
      ctx.strokeStyle = k === 0 ? '#f3e2ff' : RC;
      ctx.lineWidth = (k === 0 ? 1.8 : 3) / z;
      ctx.beginPath(); ctx.ellipse(0, D * 0.58, W * (0.16 + k * 0.1), D * (0.2 + k * 0.08), 0, ph, ph + 2.3); ctx.stroke();
    }
    ctx.restore();
    // pocket outline
    ctx.strokeStyle = RC; ctx.globalAlpha = Math.min(1, 0.55 + 0.25 * pulse + 0.4 * d + f); ctx.lineWidth = Math.max(5, 2.2 / z);
    ctx.beginPath(); ctx.moveTo(-W / 2, 0); ctx.lineTo(-W / 2, D); ctx.lineTo(W / 2, D); ctx.lineTo(W / 2, 0); ctx.stroke();
    // sealed (tutorial drills 1–2): a solid wall across the mouth instead of the hazard dashes
    if (r.sealed) {
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
      ctx.strokeStyle = CONFIG.colors.wall; ctx.lineWidth = Math.max(8, 3 / z);
      ctx.beginPath(); ctx.moveTo(-W / 2, 0); ctx.lineTo(W / 2, 0); ctx.stroke();
      ctx.restore();
      continue;
    }
    // hazard mouth: marching dashes, faster when in danger
    ctx.setLineDash(DASH); ctx.lineDashOffset = -clock * (40 + 200 * d);
    ctx.strokeStyle = '#ff5fd2'; ctx.globalAlpha = Math.min(1, 0.55 + 0.45 * Math.max(d, f)); ctx.lineWidth = Math.max(4, 2 / z);
    ctx.beginPath(); ctx.moveTo(-W / 2, 0); ctx.lineTo(W / 2, 0); ctx.stroke();
    ctx.setLineDash(NODASH); ctx.lineDashOffset = 0;
    // danger chevrons on the floor, marching into the rift
    if (d > 0.2) {
      ctx.strokeStyle = '#ff7ae0'; ctx.lineWidth = Math.max(5, 2.4 / z);
      const step = 70, off = (clock * 140) % step;
      for (let k = 0; k < 3; k++) {
        const yy = -80 - k * step + off;
        ctx.globalAlpha = Math.min(1, (d - 0.2) * 1.4) * (1 - (-yy - 10) / (3.2 * step));
        ctx.beginPath(); ctx.moveTo(-70, yy - 26); ctx.lineTo(0, yy + 8); ctx.lineTo(70, yy - 26); ctx.stroke();
      }
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

// ---- View rect (world space) for culling live draws on the big map -------------------------
export const VR = { x0: 0, y0: 0, x1: 0, y1: 0 };
export function updateViewRect() {
  const hw = V.W / 2 / RT.z + 160 / RT.z, hh = V.H / 2 / RT.z + 160 / RT.z;
  VR.x0 = Cam.x - hw; VR.x1 = Cam.x + hw; VR.y0 = Cam.y - hh; VR.y1 = Cam.y + hh;
}
export const inView = (x, y, r) => x + r > VR.x0 && x - r < VR.x1 && y + r > VR.y0 && y - r < VR.y1;
function railBounds(rc) { return rc.type === 'arc' ? [rc.x, rc.y, rc.R + 40] : [(rc.ax + rc.bx) / 2, (rc.ay + rc.by) / 2, rc.len / 2 + 40]; }
function railPathAdd(rc) {
  if (rc.type === 'arc') { ctx.moveTo(rc.x + Math.cos(rc.a0) * rc.R, rc.y + Math.sin(rc.a0) * rc.R); ctx.arc(rc.x, rc.y, rc.R, rc.a0, rc.a1); }
  else { ctx.moveTo(rc.ax, rc.ay); ctx.lineTo(rc.bx, rc.by); }
}
export function railPoint(rc, u) {   // position + tangent at distance u along a rail
  if (rc.type === 'arc') { const a = rc.a0 + u / rc.R; return [rc.x + Math.cos(a) * rc.R, rc.y + Math.sin(a) * rc.R, -Math.sin(a), Math.cos(a)]; }
  const tx = (rc.bx - rc.ax) / rc.len, ty = (rc.by - rc.ay) / rc.len;
  return [rc.ax + tx * u, rc.ay + ty * u, tx, ty];
}
function railStroke(rc, u0, u1) {
  u0 = clamp(u0, 0, rc.len); u1 = clamp(u1, 0, rc.len);
  if (u1 <= u0) return;
  ctx.beginPath();
  if (rc.type === 'arc') ctx.arc(rc.x, rc.y, rc.R, rc.a0 + u0 / rc.R, rc.a0 + u1 / rc.R);
  else { const a = railPoint(rc, u0), b = railPoint(rc, u1); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
  ctx.stroke();
}

// Track pieces: boost pads (floor), bumpers, grind rails with chase lights showing the loop direction.
export function drawTrack(w) {
  const K = CONFIG.colors, z = RT.z, sc = z * V.dpr;
  // --- boost pads ---
  for (const b of w.boosts) {
    if (!inView(b.x, b.y, b.len)) continue;
    const hl = b.len / 2, hw = b.wid / 2, f = b.flash;
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(Math.atan2(b.uy, b.ux));
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.55 + 0.3 * f;
    ctx.fillStyle = '#0d1a08'; ctx.fillRect(-hl, -hw, b.len, b.wid);
    ctx.globalAlpha = 1; ctx.lineWidth = Math.max(4, 1.8 / z); ctx.strokeStyle = K.boost;
    ctx.strokeRect(-hl, -hw, b.len, b.wid);
    ctx.save(); ctx.beginPath(); ctx.rect(-hl, -hw, b.len, b.wid); ctx.clip();
    ctx.globalCompositeOperation = 'lighter';
    const step = hw * 1.15, off = (clock * (520 + 900 * f)) % step;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(7, 3 / z);
    for (let x = -hl - step + off; x < hl + step; x += step) {
      const k = clamp(1 - Math.abs(x) / (hl + step * 0.5), 0, 1);
      ctx.globalAlpha = (0.25 + 0.75 * k) * (0.55 + 0.45 * f);
      ctx.strokeStyle = f > 0.3 ? '#f4ffe0' : K.boost;
      ctx.beginPath(); ctx.moveTo(x - hw * 0.55, -hw * 0.62); ctx.lineTo(x + hw * 0.1, 0); ctx.lineTo(x - hw * 0.55, hw * 0.62); ctx.stroke();
    }
    if (f > 0.02) { ctx.save(); ctx.scale(b.len / b.wid, 1); glowAt('glow', '#eaffc4', 0, 0, hw * 1.3, f * 0.7, sc * b.wid / b.len); ctx.restore(); }
    ctx.restore(); ctx.restore();
  }
  // --- bumpers ---
  for (const b of w.bumpers) {
    if (!inView(b.x, b.y, b.r * 3)) continue;
    const f = b.flash, pop = 1 + 0.28 * Math.sin(Math.min(1, (1 - f) * 1.4) * Math.PI) * (f > 0 ? 1 : 0), r = b.r * pop;
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.arc(b.x, b.y, r, 0, TAU); ctx.fillStyle = f > 0.4 ? '#fffbe0' : '#1a1606'; ctx.fill();
    ctx.lineWidth = Math.max(7, 3 / z); ctx.strokeStyle = K.bumper; ctx.stroke();
    ctx.globalCompositeOperation = 'lighter';
    const pulse = 0.5 + 0.5 * Math.sin(clock * 5 + b.x * 0.01);
    ctx.globalAlpha = 0.35 + 0.25 * pulse; ctx.lineWidth = Math.max(3, 1.3 / z);
    ctx.beginPath(); ctx.arc(b.x, b.y, r * 0.58, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.arc(b.x, b.y, r * (1.25 + 0.15 * pulse), 0, TAU); ctx.globalAlpha = 0.2; ctx.stroke();
    if (f > 0.01) glowAt('glow', '#fff3a0', b.x, b.y, r * 3.2, f, sc);
  }
  // --- rails: tube + hot core ---
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.lineCap = 'round';
  ctx.beginPath();
  let any = false;
  for (const rc of w.rails) { const [x, y, r] = railBounds(rc); if (inView(x, y, r)) { railPathAdd(rc); any = true; } }
  if (any) {
    ctx.strokeStyle = K.rail; ctx.lineWidth = Math.max(9, 3.6 / z); ctx.stroke();
    ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = '#f6ffe6'; ctx.globalAlpha = 0.65; ctx.lineWidth = Math.max(2.5, 1.1 / z); ctx.stroke();
  }
  for (const rc of w.rails) {
    const [bx, by, br] = railBounds(rc);
    if (!inView(bx, by, br)) continue;
    // chase lights: run clockwise on loops (the way the boost pads push), both ways on lanes
    const sp = 260, v = 480, n = Math.ceil(rc.len / sp);
    for (let k = 0; k < n; k++) {
      let u = (k * sp + clock * v) % rc.len;
      if (rc.type === 'line' && k % 2) u = rc.len - u;
      const p = railPoint(rc, u);
      ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(Math.atan2(p[3], p[2])); ctx.scale(3.2, 1);
      glowAt('glow', '#e9ffc0', 0, 0, 22, 0.75, sc * 3.2); ctx.restore();
    }
    // local flare where it was hit or is being ground
    if (rc.flash > 0.01) {
      ctx.globalAlpha = rc.flash * 0.9; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(13, 5.5 / z);
      railStroke(rc, rc.hitU - 160, rc.hitU + 160);
      const p = railPoint(rc, clamp(rc.hitU, 0, rc.len));
      glowAt('glow', '#eaffc4', p[0], p[1], 130, rc.flash * 0.8, sc);
    }
  }
  // rail ripples
  for (const r of Fx.ripples) {
    if (!r.on || r.kind !== 3) continue;
    const rc = r.ref, t = 1 - r.life / r.max, a = (1 - t) * (1 - t), d = t * 1100;
    ctx.globalAlpha = a * 0.8; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(8, 4 / z) * (1 - 0.6 * t);
    railStroke(rc, r.u - d, r.u + d);
    for (const u of [r.u - d, r.u + d]) {
      if (u < 0 || u > rc.len) continue;
      const p = railPoint(rc, u);
      glowAt('glow', '#f0ffd0', p[0], p[1], 40, a, sc);
    }
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

// Dynamic lighting: orbs light up the walls and rails they pass close to (in their own color).
export function drawProximityLight(w) {
  const z = RT.z, sc = z * V.dpr, LR = 300;
  ctx.globalCompositeOperation = 'lighter';
  for (const o of w.orbs) {
    if (!o.alive) continue;
    const ox = RP[o.id].x, oy = RP[o.id].y, col = orbColor(o.id);
    const spd = Math.min(1.4, Math.hypot(o.vx, o.vy) / o.stats.topSpeed);
    const lit = (px, py, tx, ty) => {
      const d = Math.hypot(px - ox, py - oy);
      if (d > LR) return;
      const k = (1 - d / LR); const a = k * k * (0.35 + 0.5 * spd);
      ctx.save(); ctx.translate(px, py); ctx.rotate(Math.atan2(ty, tx)); ctx.scale(3.5, 1);
      glowAt('glow', col, 0, 0, 60, a, sc * 3.5); ctx.restore();
      glowAt('glow', '#ffffff', px, py, 26, a * 0.6, sc);
    };
    for (const s of w.walls) {
      const u = clamp((ox - s.ax) * s.dx + (oy - s.ay) * s.dy, 0, s.len);
      lit(s.ax + s.dx * u, s.ay + s.dy * u, s.dx, s.dy);
    }
    for (const rc of w.rails) {
      const u = railU(rc, ox, oy), p = railPoint(rc, u);
      lit(p[0], p[1], p[2], p[3]);
    }
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

// Clash read: when two orbs are closing fast, a crackling tether shows who would win the hit right now
// (the color of the orb with more momentum along the line between them; white = even clash).
const _tj = new Float32Array(16);
export function drawTether(w) {
  const A = w.orbs[0], B = w.orbs[1];
  if (!A.alive || !B.alive || w.phase !== 'play') return;
  const ax = RP[0].x, ay = RP[0].y, bx = RP[1].x, by = RP[1].y, dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy);
  if (d > 720 || d < A.r + B.r) return;
  const nx = dx / d, ny = dy / d, aN = A.vx * nx + A.vy * ny, bN = -(B.vx * nx + B.vy * ny), closing = aN + bN;
  if (closing < 700) return;
  const pA = A.stats.mass * Math.max(0, aN), pB = B.stats.mass * Math.max(0, bN);
  const ratio = Math.max(pA, pB) / Math.max(1, Math.min(pA, pB));
  const col = ratio < CONFIG.combat.clashRatio ? '#ffffff' : orbColor(pA > pB ? 0 : 1);
  const k = clamp((720 - d) / 500, 0, 1) * clamp((closing - 700) / 1600, 0.25, 1);
  const x0 = ax + nx * A.r, y0 = ay + ny * A.r, x1 = bx - nx * B.r, y1 = by - ny * B.r, L = d - A.r - B.r;
  const seg = 8, still = Settings.reduceFlash, amp = 14 * (0.4 + k);
  for (let i = 1; i < seg; i++) _tj[i] = still ? 0 : (Math.random() - 0.5) * 2 * amp * Math.sin(Math.PI * i / seg);
  _tj[0] = _tj[seg] = 0;
  ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const [lw, a, c] of [[Math.max(16, 7 / RT.z), 0.25 + 0.5 * k, col], [Math.max(7, 3 / RT.z), 0.35 + 0.6 * k, col], [Math.max(2.5, 1.1 / RT.z), 0.5 + 0.5 * k, '#ffffff']]) {
    ctx.globalAlpha = a; ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.beginPath();
    for (let i = 0; i <= seg; i++) { const t = i / seg, px = x0 + nx * L * t - ny * _tj[i], py = y0 + ny * L * t + nx * _tj[i]; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
    ctx.stroke();
  }
  glowAt('glow', col, (x0 + x1) / 2, (y0 + y1) / 2, 60 + 60 * k, 0.4 * k, RT.z * V.dpr);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
}

// Parallax dust: a sparse field of faint motes drifting at half camera speed (depth, sense of motion).
const Dust = { n: 60, x: new Float32Array(60), y: new Float32Array(60), z: new Float32Array(60), init: false };
export function drawDust() {
  if (!QL.vignette) return;                               // High only
  if (!Dust.init) { for (let i = 0; i < Dust.n; i++) { Dust.x[i] = Math.random(); Dust.y[i] = Math.random(); Dust.z[i] = 0.25 + Math.random() * 0.5; } Dust.init = true; }
  const W = V.W, H = V.H;
  ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = '#9fd8ff';
  for (let i = 0; i < Dust.n; i++) {
    const z = Dust.z[i], tile = 900;
    let x = (Dust.x[i] * tile - Cam.x * z * RT.z * 0.6 + clock * 6) % tile, y = (Dust.y[i] * tile - Cam.y * z * RT.z * 0.6) % tile;
    if (x < 0) x += tile; if (y < 0) y += tile;
    for (let ox = 0; ox < W; ox += tile) for (let oy = 0; oy < H; oy += tile) {
      const sx = x + ox, sy = y + oy; if (sx > W || sy > H) continue;
      ctx.globalAlpha = 0.12 + 0.2 * z; const r = 0.8 + 1.6 * z;
      ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
    }
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
