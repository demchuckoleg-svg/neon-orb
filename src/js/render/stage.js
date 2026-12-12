import { CONFIG } from '../config.js';
import { TAU, clamp } from '../math.js';
import { staticClearance } from '../sim/nav.js';
import { ctx } from '../state.js';
import { RP, RT, V, clock } from './core.js';
import { QL } from './quality.js';
import { Settings } from './settings.js';
import { glowAt, hexRgb, makeCanvas, orbColor } from './colors.js';
import { Cam } from './camera.js';
import { inView } from './arena.js';
import { MONO } from './orbs.js';

// ---- Static arena layer: floor, grid, baked neon halos. Built once per arena size / quality --
const Stage = {
  canvas: null, key: '', sc: 0, s: 0.5, x0: 0, y0: 0, w: 0, h: 0,
  ensure(w) {
    const key = w.mapId + '|' + QL.stageScale;
    if (this.canvas && this.key === key) return;
    this.key = key;
    this.build(w);
  },
  build(w) {
    const A = w.arena, K = CONFIG.colors, M = w.map.riftDepth + 320;
    this.x0 = -M; this.y0 = -M; this.w = A.w + 2 * M; this.h = A.h + 2 * M;
    const budget = QL.name === 'low' ? 3e6 : 8e6;                 // baked pixels (memory on phones)
    const s = Math.min(QL.stageScale, Math.sqrt(budget / (this.w * this.h)));
    this.sc = s; this.s = s;
    const c = makeCanvas(this.w * s, this.h * s), g = c.getContext('2d');
    g.setTransform(s, 0, 0, s, M * s, M * s);
    // void beyond the walls: faint deterministic star dust
    let seed = 1234567;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    g.fillStyle = 'rgba(150, 180, 255, 0.22)';
    for (let i = 0; i < 420; i++) {
      const x = -M + rnd() * this.w, y = -M + rnd() * this.h, sz = 2 + rnd() * 4;
      if (x > -20 && x < A.w + 20 && y > -20 && y < A.h + 20) continue;
      g.fillRect(x, y, sz, sz);
    }
    // floor
    const fg = g.createRadialGradient(A.cx, A.cy, 0, A.cx, A.cy, Math.hypot(A.w, A.h) / 2);
    fg.addColorStop(0, '#0f1729'); fg.addColorStop(0.6, '#0a101e'); fg.addColorStop(1, '#060912');
    g.fillStyle = fg; g.fillRect(0, 0, A.w, A.h);
    g.beginPath();
    for (let x = 100; x < A.w; x += 100) { g.moveTo(x, 0); g.lineTo(x, A.h); }
    for (let y = 100; y < A.h; y += 100) { g.moveTo(0, y); g.lineTo(A.w, y); }
    g.strokeStyle = 'rgba(80, 140, 220, 0.07)'; g.lineWidth = 2; g.stroke();
    g.beginPath();
    for (let x = 400; x < A.w; x += 400) { g.moveTo(x, 0); g.lineTo(x, A.h); }
    for (let y = 400; y < A.h; y += 400) { g.moveTo(0, y); g.lineTo(A.w, y); }
    g.strokeStyle = 'rgba(90, 175, 255, 0.12)'; g.lineWidth = 3; g.stroke();
    g.fillStyle = 'rgba(130, 210, 255, 0.28)';
    for (let x = 400; x < A.w; x += 400) for (let y = 400; y < A.h; y += 400) { g.fillRect(x - 10, y - 2, 20, 4); g.fillRect(x - 2, y - 10, 4, 20); }
    // circuit-board traces: deterministic 45° routed traces ending in vias, plus panel plates + sector labels
    if (QL.tech) {
      let ts = 99173; const tr = () => (ts = (ts * 16807) % 2147483647) / 2147483647;
      const step = 100, nT = Math.min(140,Math.round(A.w * A.h / 390000));
      g.lineCap = 'round'; g.lineJoin = 'round';
      const dirs = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
      for (let i = 0; i < nT; i++) {
        let x = Math.round(tr() * A.w / step) * step, y = Math.round(tr() * A.h / step) * step, d = (tr() * 8) | 0;
        if (staticClearance(w, x, y) < 90) continue;
        g.beginPath(); g.moveTo(x, y);
        const segs = 2 + ((tr() * 4) | 0);
        let ok = true;
        for (let k = 0; k < segs; k++) {
          const len = (1 + ((tr() * 3) | 0)) * step;
          const nx = x + dirs[d][0] * len, ny = y + dirs[d][1] * len;
          if (nx < 40 || ny < 40 || nx > A.w - 40 || ny > A.h - 40 || staticClearance(w, nx, ny) < 70) { ok = k > 0; break; }
          x = nx; y = ny; g.lineTo(x, y);
          d = (d + (tr() < 0.5 ? 1 : 7)) % 8;
        }
        if (!ok) continue;
        g.strokeStyle = 'rgba(56, 232, 255, 0.10)'; g.lineWidth = 5; g.stroke();
        g.strokeStyle = 'rgba(150, 245, 255, 0.10)'; g.lineWidth = 1.6; g.stroke();
        g.beginPath(); g.arc(x, y, 9, 0, TAU); g.fillStyle = 'rgba(56, 232, 255, 0.22)'; g.fill();
        g.beginPath(); g.arc(x, y, 4, 0, TAU); g.fillStyle = '#060912'; g.fill();
      }
      // panel plates on an 800-unit lattice with chamfered corners
      g.strokeStyle = 'rgba(56, 232, 255, 0.06)'; g.lineWidth = 3;
      for (let px = 400; px < A.w - 400; px += 800) for (let py = 400; py < A.h - 400; py += 800) {
        if (tr() < 0.55) continue;
        const pw = 800 - 60, c = 60, x0 = px + 30, y0 = py + 30;
        g.beginPath(); g.moveTo(x0 + c, y0); g.lineTo(x0 + pw, y0); g.lineTo(x0 + pw, y0 + pw - c); g.lineTo(x0 + pw - c, y0 + pw);
        g.lineTo(x0, y0 + pw); g.lineTo(x0, y0 + c); g.closePath(); g.stroke();
      }
      g.font = `800 34px ${MONO}`; g.fillStyle = 'rgba(56, 232, 255, 0.13)'; g.textAlign = 'left';
      const qx = [0.08, 0.62], qy = [0.07, 0.62];
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
        const lx = A.w * qx[a], ly = A.h * qy[b] + 60;
        if (staticClearance(w, lx + 150, ly - 10) > 120) g.fillText(`SEC-${a}${b} // ${w.map.name.toUpperCase()}`, lx, ly);
      }
    }
    // center emblem
    g.strokeStyle = 'rgba(0, 229, 255, 0.16)'; g.lineWidth = 4; g.beginPath(); g.arc(A.cx, A.cy, 220, 0, TAU); g.stroke();
    g.strokeStyle = 'rgba(0, 229, 255, 0.08)'; g.lineWidth = 2; g.beginPath(); g.arc(A.cx, A.cy, 300, 0, TAU); g.stroke();
    g.setLineDash([34, 26]); g.beginPath(); g.arc(A.cx, A.cy, 540, 0, TAU); g.stroke(); g.setLineDash([]);
    // obstacle floor glows + wall halos (additive)
    g.globalCompositeOperation = 'lighter';
    const pr = hexRgb(K.pillar), mr = hexRgb(K.monolith), wr = hexRgb(K.wall);
    for (const p of w.pillars) {
      const gr = g.createRadialGradient(p.x, p.y, p.r * 0.8, p.x, p.y, p.r * 3);
      gr.addColorStop(0, `rgba(${pr},0.22)`); gr.addColorStop(1, `rgba(${pr},0)`);
      g.fillStyle = gr; g.beginPath(); g.arc(p.x, p.y, p.r * 3, 0, TAU); g.fill();
    }
    for (const m of w.monoliths) {
      g.save(); g.translate(m.x, m.y); g.rotate(m.angle); g.scale(1, 0.4);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, m.w * 0.85);
      gr.addColorStop(0, `rgba(${mr},0.2)`); gr.addColorStop(1, `rgba(${mr},0)`);
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, m.w * 0.85, 0, TAU); g.fill(); g.restore();
    }
    g.lineCap = 'round';
    const halo = [[130, 0.03], [70, 0.055], [30, 0.11]];
    for (const [lw, a] of halo) {
      g.beginPath();
      for (const sg of w.walls) { g.moveTo(sg.ax, sg.ay); g.lineTo(sg.bx, sg.by); }
      g.strokeStyle = `rgba(${wr},${a})`; g.lineWidth = lw; g.stroke();
    }
    // rails: soft lime halo; pads + bumpers: floor glow
    const rr = hexRgb(K.rail), br = hexRgb(K.bumper);
    for (const [lw, a] of [[110, 0.035], [56, 0.06], [24, 0.1]]) {
      g.beginPath();
      for (const rc of w.rails) {
        if (rc.type === 'arc') { g.moveTo(rc.x + Math.cos(rc.a0) * rc.R, rc.y + Math.sin(rc.a0) * rc.R); g.arc(rc.x, rc.y, rc.R, rc.a0, rc.a1); }
        else { g.moveTo(rc.ax, rc.ay); g.lineTo(rc.bx, rc.by); }
      }
      g.strokeStyle = `rgba(${rr},${a})`; g.lineWidth = lw; g.stroke();
    }
    for (const b of w.boosts) {
      g.save(); g.translate(b.x, b.y); g.rotate(Math.atan2(b.uy, b.ux)); g.scale(1, b.wid / b.len);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, b.len * 0.75);
      gr.addColorStop(0, `rgba(${rr},0.16)`); gr.addColorStop(1, `rgba(${rr},0)`);
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, b.len * 0.75, 0, TAU); g.fill(); g.restore();
    }
    for (const b of w.bumpers) {
      const gr = g.createRadialGradient(b.x, b.y, b.r * 0.8, b.x, b.y, b.r * 3.4);
      gr.addColorStop(0, `rgba(${br},0.22)`); gr.addColorStop(1, `rgba(${br},0)`);
      g.fillStyle = gr; g.beginPath(); g.arc(b.x, b.y, b.r * 3.4, 0, TAU); g.fill();
    }
    // loop channels: faint lane markings on the floor along each route
    g.globalCompositeOperation = 'source-over';
    if (w.routes.length > 1) {
      g.setLineDash([60, 50]); g.strokeStyle = `rgba(${rr},0.07)`; g.lineWidth = 6;
      for (const rt of w.routes) { g.beginPath(); g.ellipse(rt.x, rt.y, rt.rx, rt.ry, 0, 0, TAU); g.stroke(); }
      g.setLineDash([]);
    }
    // rift pockets: dark recess (animated energy is drawn live)
    g.globalCompositeOperation = 'source-over';
    for (const r of w.rifts) {
      g.fillStyle = '#05020c'; g.fillRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
    }
    this.canvas = c;
  }
};
export function drawNexus(w){
  const z=RT.z;ctx.save();ctx.globalCompositeOperation='lighter';ctx.lineCap='round';
  for(const b of w.wells){
    if(!inView(b.x,b.y,b.r))continue;
    ctx.save();ctx.translate(b.x,b.y);
    const color='#647aff';
    const g=ctx.createRadialGradient(0,0,0,0,0,b.r);
    g.addColorStop(0,'#556afe42');g.addColorStop(.85,'#4359ff12');g.addColorStop(1,'#4359ff00');
    ctx.fillStyle=g;ctx.fillRect(-b.r,-b.r,2*b.r,2*b.r);
    ctx.strokeStyle=color;ctx.lineWidth=1.6/z;
    ctx.rotate(Settings.reduceFlash?0:clock*.58);
    for(let i=0;i<3;i++){
      ctx.rotate(TAU/3);ctx.beginPath();
      for(let j=0;j<=32;j++){
        const f=j/32,r=b.r*(1-.79*f),a=f*2.35;ctx.lineTo(r*Math.cos(a),r*Math.sin(a));
      }
      ctx.globalAlpha=.42;ctx.stroke();
    }
    ctx.restore();
  }
  for(const g of w.gates){
    if(!inView(g.x,g.y,2*g.r))continue;
    ctx.save();ctx.translate(g.x,g.y);
    const r=g.r,c=g.color;
    glowAt('glow',c,0,0,r*2.4,.42,z*V.dpr);
    ctx.globalAlpha=.92;
    ctx.globalCompositeOperation='source-over';ctx.fillStyle='#061320dc';ctx.strokeStyle=c;ctx.lineWidth=2/z;
    ctx.beginPath();ctx.arc(0,0,r,0,TAU);ctx.fill();ctx.stroke();
    ctx.fillStyle=c;ctx.font='800 '+Math.min(96,22/z)+'px '+MONO;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(g.id,0,0);
    ctx.globalCompositeOperation='lighter';
    ctx.globalAlpha=.56;
    for(let k=0;k<3 && r*z>10;k++){
      const a=k*TAU/3+(Settings.reduceFlash?0:clock*1.1);ctx.beginPath();ctx.arc(0,0,r*1.13,a,a+1.23);ctx.stroke();
      ctx.beginPath();ctx.arc(0,0,r*.79,-a,-a+.71);ctx.stroke();
    }
    ctx.restore();
  }
  for(const p of w.prisms){
    if(!inView(p.x,p.y,p.r+90))continue;
    ctx.save();ctx.translate(p.x,p.y);
    const r=p.r,col='#ff7658';
    if(p.down>0){
      ctx.globalAlpha=.35;ctx.strokeStyle=col;ctx.lineWidth=2/z;
      ctx.beginPath();ctx.arc(0,0,r,-Math.PI/2,TAU*(1-p.down/6)-Math.PI/2);ctx.stroke();
    }else{
      glowAt('glow',col,0,0,r*2.5,.34+.4*p.flash,z*V.dpr);
      ctx.globalAlpha=.88;
      ctx.strokeStyle=p.flash>.4?'#fff':col;ctx.lineWidth=Math.max(2/z,5);ctx.fillStyle='#ff4e291e';
      ctx.beginPath();
      for(let k=0;k<6;k++)ctx.lineTo(r*Math.cos(k*TAU/6),r*Math.sin(k*TAU/6));
      ctx.closePath();ctx.fill();ctx.stroke();
      if(r*z>7){
        ctx.beginPath();ctx.moveTo(-r*.36,-r*.55);ctx.lineTo(r*.06,-r*.11);ctx.lineTo(-r*.17,r*.1);ctx.lineTo(r*.26,r*.57);ctx.stroke();
      }
    }
    ctx.restore();
  }
  ctx.restore();
}
// The moving light sits on the qualifying surface, not on the opponent.
export function drawSkim(w){
  if(w.phase!=='play')return;
  const z=RT.z;
  for(const o of w.orbs){
    const s=o.skimFace, k=o.skim;
    if(!o.alive||!s||k<=0)continue;
    const pos=RP[o.id],dir=Math.sign(o.vx*s.dx+o.vy*s.dy)||1;
    const u=clamp((pos.x-s.ax)*s.dx+(pos.y-s.ay)*s.dy,0,s.len);
    const x=s.ax+u*s.dx,y=s.ay+u*s.dy;
    const color=orbColor(o.id);
    ctx.save();ctx.translate(x,y);
    ctx.transform(s.dx*dir,s.dy*dir,s.nx*o.skimSide,s.ny*o.skimSide,0,0);
    ctx.globalCompositeOperation='lighter';
    const tail=105+150*k,front=32;
    const grad=ctx.createLinearGradient(-tail,0,front,0);
    grad.addColorStop(0,color+'00');grad.addColorStop(.79,color);grad.addColorStop(.92,'#ffffff');grad.addColorStop(1,color+'00');
    ctx.fillStyle=grad;ctx.globalAlpha=.38+.58*k;
    const h=Math.min(9,2.4/z);
    ctx.fillRect(-tail,6,tail+front,h);
    ctx.globalAlpha=.06+.14*k;
    ctx.fillRect(-tail,6,tail+front,h*4);
    ctx.restore();
  }
}

export function drawStage(w) {
  Stage.ensure(w);
  const S = Stage, z = RT.z, pad = 80 / z;
  const hw = V.W / 2 / z + pad, hh = V.H / 2 / z + pad;
  const x0 = Math.max(Cam.x - hw, S.x0), y0 = Math.max(Cam.y - hh, S.y0);
  const x1 = Math.min(Cam.x + hw, S.x0 + S.w), y1 = Math.min(Cam.y + hh, S.y0 + S.h);
  if (x1 <= x0 || y1 <= y0) return;
  const cw = S.canvas.width, ch = S.canvas.height;
  const sx = clamp((x0 - S.x0) * S.s, 0, cw - 1), sy = clamp((y0 - S.y0) * S.s, 0, ch - 1);
  const sw = Math.min((x1 - x0) * S.s, cw - sx), sh = Math.min((y1 - y0) * S.s, ch - sy);
  if (sw < 1 || sh < 1) return;
  ctx.drawImage(S.canvas, sx, sy, sw, sh, S.x0 + sx / S.s, S.y0 + sy / S.s, sw / S.s, sh / S.s);
}

// ---- Vignette (screen-sized, rebuilt on resize) ------------------------------------------------
export const Vig = {
  c: null, key: '', w: 0, h: 0,
  draw() {
    if (!QL.vignette) return;
    if (!this.c || this.w !== V.W || this.h !== V.H) {
      this.w = V.W; this.h = V.H;
      const cw = Math.max(8, Math.round(V.W / 4)), ch = Math.max(8, Math.round(V.H / 4));
      this.c = makeCanvas(cw, ch);
      const g = this.c.getContext('2d'), R = Math.hypot(cw, ch) / 2;
      const gr = g.createRadialGradient(cw / 2, ch / 2, R * 0.42, cw / 2, ch / 2, R);
      gr.addColorStop(0, 'rgba(2,3,8,0)'); gr.addColorStop(0.6, 'rgba(2,3,8,0.28)'); gr.addColorStop(1, 'rgba(2,3,8,0.66)');
      g.fillStyle = gr; g.fillRect(0, 0, cw, ch);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.c, 0, 0, V.W, V.H);
  }
};
