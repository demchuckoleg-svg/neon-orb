import { CONFIG } from '../config.js';
import { TAU, clamp } from '../math.js';
import { solo } from '../sim/world.js';
import { ctx } from '../state.js';
import { Input } from '../input.js';
import { RP, RT, V, clock } from './core.js';
import { Settings } from './settings.js';
import { glowAt, orbColor } from './colors.js';
import { IF, NODASH, OS, RiftFx, easeOutBack, easeOutCubic } from './particles.js';
import { Fx } from './fx.js';
import { Cam, CamFx } from './camera.js';
import { MONO, fontPx, visualRadius } from './orbs.js';
import { TUT_STEPS, Tut } from '../tutorial.js';
import { STYLE_NAMES } from '../sim/ai.js';

const MOVE_NAMES = { rim: 'OUTSIDE TRACK', grind: 'RAIL GRIND', escape: 'BOOST ESCAPE' };
function orbTag(o, barW) {
  if (barW < 120) return '';
  if (!o.ai) return ' // CORE';
  const mv = MOVE_NAMES[o.ai.mode];
  return ' // ' + (STYLE_NAMES[o.ai.style] || 'BOT') + (mv && barW >= 200 ? ' > ' + mv : '');
}

export function drawWorldUI(w) {
  const z = RT.z, LOCK = CONFIG.colors.lockout;
  for (const o of w.orbs) {
    if (!o.alive) continue;
    const pos = RP[o.id], r = visualRadius(o), locked = o.lockoutTimer > 0, col = orbColor(o.id);
    if (locked && o.lockoutDur > 0) {                          // lockout: spinning gold segments that shrink as it expires
      const t = o.lockoutTimer / o.lockoutDur, rad = r + (7 + t * 26) / z, rot = clock * 7;
      ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
      ctx.strokeStyle = LOCK; ctx.globalAlpha = 0.95; ctx.lineWidth = 3 / z;
      ctx.beginPath();
      for (let k = 0; k < 3; k++) { const a0 = rot + k * TAU / 3; ctx.moveTo(pos.x + Math.cos(a0) * rad, pos.y + Math.sin(a0) * rad); ctx.arc(pos.x, pos.y, rad, a0, a0 + 1.4); }
      ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
    }
    if (((!o.ai && !(w.mode === 'tutorial' && o.id === 1)) || o.skim>0) && o.inMag > 0.08) {
      const a = Math.atan2(o.inY, o.inX), d = r + 16 / z;
      ctx.save();
      ctx.translate(pos.x + Math.cos(a) * d, pos.y + Math.sin(a) * d); ctx.rotate(a); ctx.scale(0.9 / z, 0.9 / z);
      ctx.globalAlpha = 1; ctx.fillStyle = locked ? 'rgba(255, 209, 102, 0.6)' : '#ffffff';
      if(o.skim>0){
        ctx.globalCompositeOperation='source-over';ctx.lineJoin='round';ctx.lineCap='round';
        ctx.beginPath();
        for(const x of [-7,3]){ctx.moveTo(x,-6);ctx.lineTo(x+7,0);ctx.lineTo(x,6)}
        ctx.strokeStyle='#061320';ctx.lineWidth=6;ctx.stroke();
        ctx.strokeStyle='#bbffea';ctx.lineWidth=2.5+o.skim;ctx.stroke();
      }else{
        ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(-7, -8); ctx.lineTo(-3, 0); ctx.lineTo(-7, 8); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
    ctx.font = fontPx(800, 12 / z); ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    const ly = pos.y - r - 14 / z;
    ctx.globalAlpha = 0.9; ctx.lineWidth = 3.5 / z; ctx.strokeStyle = 'rgba(4,6,12,0.85)';
    ctx.strokeText(playerName(w, o.id), pos.x, ly);
    ctx.fillStyle = col; ctx.fillText(playerName(w, o.id), pos.x, ly);
    ctx.globalAlpha = 1;
  }
}

export function playerName(w, id) {
  if (w.mode === 'bot') return id ? 'BOT' : 'P1';
  if (w.mode === 'watch') return id ? 'BOT B' : 'BOT A';
  if (w.mode === 'tutorial') return id ? 'DUMMY' : 'YOU';
  return 'P' + (id + 1);
}
const diffName = d => d === 'hard' ? 'VETERAN' : 'ROOKIE';
function tierColor(o) {
  const C = CONFIG.combat, K = CONFIG.colors.tier;
  return o.integrity >= C.integrityHigh ? K.high : o.integrity >= C.integrityLow ? K.mid : K.crit;
}

function worldToScreen(x, y) { return [(x - Cam.x) * V.zoom + V.W / 2, (y - Cam.y) * V.zoom + V.H / 2]; }
export const toSX = x => (x - Cam.x) * RT.z + V.W / 2 + RT.ox, toSY = y => (y - Cam.y) * RT.z + V.H / 2 + RT.oy;

// A single contact accent, aligned to the collision normal. Keep the world
// underneath visible and let the existing particles take over on release.
export function drawImpactFrame(w) {
  if(!IF.on||Settings.reduceFlash)return;
  const t=IF.t/IF.dur,fade=1-clamp((t-.18)/.82,0,1)**1.35;
  const ko=IF.kind===1, launch=IF.kind===2;
  const short=Math.min(V.W,V.H), rad=clamp(short*.21,70,200)*(ko?1.32:.76+.34*IF.strength);
  const x=toSX(IF.wx),y=toSY(IF.wy);
  const c0=orbColor(IF.loser<0?0:1-IF.loser),c1=orbColor(IF.loser<0?1:IF.loser);
  const expand=easeOutCubic(t);
  ctx.save();
  ctx.globalCompositeOperation='source-over';ctx.globalAlpha=fade*(ko ? .55:.32);
  ctx.fillStyle='#020618';ctx.fillRect(0,0,V.W,V.H);
  ctx.translate(x,y);ctx.rotate(Math.atan2(IF.ny,IF.nx));
  ctx.globalCompositeOperation='lighter';ctx.lineCap='round';
  function shard(a,r,len,width,color,bend=0){
    ctx.save();ctx.rotate(a);ctx.fillStyle=color;
    ctx.beginPath();ctx.moveTo(r,0);ctx.lineTo(r+len*.22,width);ctx.lineTo(r+len,bend);ctx.lineTo(r+len*.34,-width*.4);ctx.closePath();ctx.fill();ctx.restore();
  }
  ctx.globalAlpha=fade;
  // Split arc for a clash, a forward compression wave for a launch, a
  // fractured halo for a shatter.
  for(let i=0;i<2;i++){
    const side=i?1:-1,color=i?c1:c0;
    ctx.save();ctx.scale(side,1);
    const r=rad*(.27+.79*expand)*(launch&&!i ? .42:1);
    const glow=ctx.createRadialGradient(r*.22,0,0,r*.22,0,r*1.6);
    glow.addColorStop(0,color+'47');glow.addColorStop(1,color+'00');
    ctx.fillStyle=glow;ctx.fillRect(-2*r,-2*r,4*r,4*r);
    ctx.strokeStyle=color;ctx.lineWidth=2.8*(1-t)+.3;
    ctx.beginPath();ctx.ellipse(0,0,r*(launch ? .68:1),r,-1*.09,-1.23,1.23);ctx.stroke();
    ctx.strokeStyle='#ffffff';ctx.lineWidth=1.2;
    ctx.beginPath();ctx.arc(0,0,r*.83,-.5,.5);ctx.stroke();
    ctx.restore();
  }
  for(let k=0;k<IF.n;k++){
    const a=IF.ang[k],d=IF.inner[k],color=Math.cos(a)>0?c1:c0;
    const distance=rad*(.1+d*.5+expand*(.26+d*1.4));
    const len=rad*(.19+IF.wid[k])*(1.16-t);
    ctx.globalAlpha=fade*(.43+.56*d);
    shard(a,distance,len,(ko?5:2.5)*d,k%4===0?'#ffffff':color,ko?len*.17:0);
  }
  ctx.globalAlpha=fade;
  for(let i=0;i<2;i++){
    const a=i*Math.PI;
    const s=rad*(1.12-.46*t);
    shard(a,0,s*(launch?(i ? .37:1.55):.78),6,i?c0:c1);
    shard(a+Math.PI/2,0,s*(launch ? .68:1.37),4,i?c1:c0);
    shard(a+.07,0,s*.83,1.35,'#ffffff');
    shard(a+Math.PI/2,0,s*.89,1.85,'#ffffff');
  }
  const flare=ctx.createRadialGradient(0,0,0,0,0,rad*.24);
  flare.addColorStop(0,'#ffffff');flare.addColorStop(.24,'#e1faffb8');flare.addColorStop(1,'#73bcff00');
  ctx.fillStyle=flare;ctx.fillRect(-rad,-rad,2*rad,2*rad);
  ctx.restore();
}

export function drawLetterbox() {
  const k = CamFx.letter;
  if (k < 0.01) return;
  const h = V.H * 0.085 * k * k * (3 - 2 * k);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, V.W, h); ctx.fillRect(0, V.H - h, V.W, h);
  ctx.fillStyle = 'rgba(0,229,255,0.35)';
  ctx.fillRect(0, h - 1.5, V.W * k, 1.5); ctx.fillRect(V.W * (1 - k), V.H - h, V.W * k, 1.5);
}

function drawOffscreenPointers(w) {
  const pad = 36, topPad = V.safe.top + 70;
  for (const o of w.orbs) {
    if (!o.alive || (solo(w) && o.id === 0)) continue;
    const [sx, sy] = worldToScreen(RP[o.id].x, RP[o.id].y);
    if (sx > 20 && sx < V.W - 20 && sy > topPad && sy < V.H - 20) continue;
    const ang = Math.atan2(RP[o.id].y - Cam.y, RP[o.id].x - Cam.x);
    const cx = V.W / 2, cy = (V.H + topPad) / 2;
    const dx = Math.cos(ang), dy = Math.sin(ang);
    const tx = Math.abs(dx) > 1e-6 ? (V.W / 2 - pad) / Math.abs(dx) : 1e9;
    const ty = Math.abs(dy) > 1e-6 ? ((V.H - topPad) / 2 - pad) / Math.abs(dy) : 1e9;
    const t = Math.min(tx, ty);
    // A shattered opponent is one clean hit from KO: the pointer turns red and pulses urgently.
    const urgent = o.shattered, calm = Settings.reduceFlash;
    const pulse = urgent ? (calm ? 0.6 : 0.5 + 0.5 * Math.sin(clock * 14)) : 0;
    const col = urgent ? '#ff2d55' : orbColor(o.id), sc = urgent ? 1.25 + 0.25 * pulse : 1;
    ctx.save();
    ctx.translate(cx + dx * t, cy + dy * t); ctx.rotate(ang); ctx.scale(sc, sc);
    ctx.globalCompositeOperation = 'lighter';
    glowAt('glow', col, 0, 0, urgent ? 34 : 26, urgent ? 0.5 + 0.45 * pulse : 0.6, V.dpr * sc);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-8, -9); ctx.lineTo(-4, 0); ctx.lineTo(-8, 9); ctx.closePath(); ctx.fill();
    if (urgent) {
      ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = 0.35 + 0.55 * pulse; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(0, 0, 17 + 5 * pulse, 0, TAU); ctx.stroke();
    }
    ctx.restore();
  }
}

function drawSticks(w) {
  if (w.mode === '2p' && Input.touchSeen) {
    ctx.strokeStyle = 'rgba(123,232,255,0.12)'; ctx.lineWidth = 2; ctx.setLineDash([10, 10]);
    ctx.beginPath(); ctx.moveTo(V.W / 2, V.safe.top + 80); ctx.lineTo(V.W / 2, V.H); ctx.stroke(); ctx.setLineDash(NODASH);
  }
  Input.sticks.forEach((s, i) => {
    if (!s.active) return;
    ctx.strokeStyle = 'rgba(123, 232, 255, 0.35)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(s.ox, s.oy, CONFIG.input.stickRadius, 0, TAU); ctx.stroke();
    ctx.fillStyle = i === 0 ? 'rgba(0, 229, 255, 0.55)' : 'rgba(255, 59, 107, 0.55)';
    ctx.beginPath(); ctx.arc(s.cx, s.cy, 18, 0, TAU); ctx.fill();
  });
}

function drawMinimap(w) {
  const A = w.arena, mmW = Math.min(150, V.W * 0.3), mmH = (A.h / A.w) * mmW;
  const mmX = V.W - mmW - 12 - V.safe.right, mmY = V.H - mmH - 12 - V.safe.bottom;
  if((Math.max(Cam.x,A.w-Cam.x)*RT.z<V.W*.51 && Math.max(Cam.y,A.h-Cam.y)*RT.z<V.H*.51)
      || Input.sticks.some(s=>s.active && s.ox>mmX-CONFIG.input.stickRadius && s.oy>mmY-CONFIG.input.stickRadius)
      || w.orbs.some(o=>o.alive && toSX(o.x)>mmX-26 && toSY(o.y)>mmY-26))return;
  const sx = mmW / A.w, sy = mmH / A.h;
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(8, 12, 22, 0.78)'; ctx.strokeStyle = 'rgba(0, 229, 255, 0.35)'; ctx.lineWidth = 1.5;
  ctx.fillRect(mmX, mmY, mmW, mmH); ctx.strokeRect(mmX, mmY, mmW, mmH);
  ctx.strokeStyle = CONFIG.colors.rift;
  w.rifts.forEach((r, i) => {
    const d = RiftFx[i] ? RiftFx[i].danger : 0;
    ctx.lineWidth = 3 + 3 * d; ctx.globalAlpha = 0.75 + 0.25 * d;
    ctx.beginPath();
    if (r.side === 'top' || r.side === 'bottom') { const y = mmY + (r.side === 'top' ? 0 : mmH); ctx.moveTo(mmX + r.p0 * sx, y); ctx.lineTo(mmX + r.p1 * sx, y); }
    else { const x = mmX + (r.side === 'left' ? 0 : mmW); ctx.moveTo(x, mmY + r.p0 * sy); ctx.lineTo(x, mmY + r.p1 * sy); }
    ctx.stroke();
  });
  ctx.globalAlpha = 1;
  const K = CONFIG.colors;
  if (w.boosts.length) {
    ctx.fillStyle = 'rgba(182,255,59,0.35)';
    for (const b of w.boosts) {
      ctx.save(); ctx.translate(mmX + b.x * sx, mmY + b.y * sy); ctx.rotate(Math.atan2(b.uy, b.ux));
      ctx.fillRect(-b.len * sx / 2, -b.wid * sx / 2, b.len * sx, b.wid * sx); ctx.restore();
    }
  }
  if (w.rails.length) {
    ctx.strokeStyle = K.rail; ctx.lineWidth = 1.6; ctx.beginPath();
    for (const rc of w.rails) {
      if (rc.type === 'arc') { ctx.moveTo(mmX + (rc.x + Math.cos(rc.a0) * rc.R) * sx, mmY + (rc.y + Math.sin(rc.a0) * rc.R) * sy); ctx.ellipse(mmX + rc.x * sx, mmY + rc.y * sy, rc.R * sx, rc.R * sy, 0, rc.a0, rc.a1); }
      else { ctx.moveTo(mmX + rc.ax * sx, mmY + rc.ay * sy); ctx.lineTo(mmX + rc.bx * sx, mmY + rc.by * sy); }
    }
    ctx.stroke();
  }
  ctx.fillStyle = K.bumper;
  for (const b of w.bumpers) { ctx.beginPath(); ctx.arc(mmX + b.x * sx, mmY + b.y * sy, Math.max(1.8, b.r * sx), 0, TAU); ctx.fill(); }
  ctx.fillStyle = '#35c9ff';
  for (const p of w.pillars) { ctx.beginPath(); ctx.arc(mmX + p.x * sx, mmY + p.y * sy, Math.max(2, p.r * sx), 0, TAU); ctx.fill(); }
  ctx.fillStyle = '#ff55ee';
  for (const m of w.monoliths) {
    ctx.save(); ctx.translate(mmX + m.x * sx, mmY + m.y * sy); ctx.rotate(m.angle);
    ctx.fillRect(-m.w * sx / 2, -Math.max(1, m.h * sy) / 2, m.w * sx, Math.max(2, m.h * sy)); ctx.restore();
  }
  ctx.save();
  ctx.beginPath();ctx.rect(mmX,mmY,mmW,mmH);ctx.clip();
  ctx.strokeStyle='#c2eaff70';ctx.lineWidth=1;
  ctx.strokeRect(mmX+(Cam.x-V.W/2/RT.z)*sx,mmY+(Cam.y-V.H/2/RT.z)*sy,V.W*sx/RT.z,V.H*sy/RT.z);
  ctx.fillStyle='#ff7658';
  for(const p of w.prisms)if(p.down<=0)ctx.fillRect(mmX+p.x*sx-1.3,mmY+p.y*sy-1.3,2.6,2.6);
  for(const g of w.gates){
    ctx.strokeStyle=g.color;ctx.lineWidth=1.6;ctx.beginPath();ctx.arc(mmX+g.x*sx,mmY+g.y*sy,3,0,TAU);ctx.stroke();
  }
  ctx.restore();
  for (const o of w.orbs) {
    if (!o.alive) continue;
    ctx.fillStyle = orbColor(o.id);
    ctx.beginPath(); ctx.arc(mmX + o.x * sx, mmY + o.y * sy, 3.5, 0, TAU); ctx.fill();
  }
}

function drawHud(w) {
  const S = V.safe, top = S.top + 8, barH = 13, scoreW = 92, C = CONFIG.combat, K = CONFIG.colors;
  const total = V.W - S.left - S.right - 24;
  const barW = Math.max(70, (total - scoreW) / 2);
  const xL = S.left + 12, xR = V.W - S.right - 12, calm = Settings.reduceFlash;
  const NSEG = barW > 200 ? 20 : 10, gap = 2, skew = 5;
  ctx.globalCompositeOperation = 'source-over'; ctx.textBaseline = 'alphabetic';
  w.orbs.forEach((o, i) => {
    const st = OS[i], left = i === 0, x0 = left ? xL : xR - barW, y = top + 17, col = orbColor(i);
    const sw = (barW - gap * (NSEG - 1)) / NSEG;
    // segment k (0 = nearest the player's own edge) as a slanted parallelogram
    const segPath = k => {
      const sx = left ? x0 + k * (sw + gap) : x0 + barW - (k + 1) * (sw + gap) + gap;
      const sk = left ? skew : -skew;
      ctx.beginPath(); ctx.moveTo(sx + sk, y); ctx.lineTo(sx + sw + sk, y); ctx.lineTo(sx + sw - sk, y + barH); ctx.lineTo(sx - sk, y + barH); ctx.closePath();
    };
    // chamfered backing plate
    const px0 = x0 - 6, px1 = x0 + barW + 6, py0 = top - 2, py1 = y + barH + 12, c = 8;
    ctx.beginPath();
    if (left) { ctx.moveTo(px0, py0); ctx.lineTo(px1 - c, py0); ctx.lineTo(px1, py0 + c); ctx.lineTo(px1, py1); ctx.lineTo(px0 + c, py1); ctx.lineTo(px0, py1 - c); }
    else { ctx.moveTo(px1, py0); ctx.lineTo(px0 + c, py0); ctx.lineTo(px0, py0 + c); ctx.lineTo(px0, py1); ctx.lineTo(px1 - c, py1); ctx.lineTo(px1, py1 - c); }
    ctx.closePath(); ctx.fillStyle = 'rgba(4,8,16,0.72)'; ctx.fill();
    ctx.strokeStyle = col; ctx.globalAlpha = 0.45; ctx.lineWidth = 1; ctx.stroke(); ctx.globalAlpha = 1;
    const frac = clamp(o.integrity / 100, 0, 1), gfrac = clamp(st.hudGhost / 100, 0, 1);
    const p = calm ? 0.5 + 0.5 * Math.sin(clock * 4) : 0.5 + 0.5 * Math.sin(clock * 13);
    for (let k = 0; k < NSEG; k++) {
      const v0 = k / NSEG, v1 = (k + 1) / NSEG, fill = clamp((frac - v0) / (v1 - v0), 0, 1), ghost = clamp((gfrac - v0) / (v1 - v0), 0, 1);
      segPath(k);
      if (o.shattered) { ctx.fillStyle = k % 2 ? '#ff2d55' : '#ff5c7c'; ctx.globalAlpha = 0.35 + 0.6 * p; ctx.fill(); ctx.globalAlpha = 1; continue; }
      if (fill >= 0.999) { ctx.fillStyle = tierColor(o); ctx.fill(); if (st.hudHit > 0) { ctx.globalAlpha = st.hudHit * 0.6; ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.globalAlpha = 1; } }
      else if (ghost > 0.001) { ctx.fillStyle = '#ffffff'; ctx.globalAlpha = st.hudHold > 0 ? 0.9 : 0.55; ctx.fill(); ctx.globalAlpha = 1; }
      else { ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.fill(); }
      if (fill > 0.001 && fill < 0.999) { ctx.save(); ctx.clip(); ctx.fillStyle = tierColor(o);
        const sx = left ? x0 + k * (sw + gap) - skew : x0 + barW - (k + 1) * (sw + gap) + gap - skew;
        ctx.fillRect(left ? sx : sx + (sw + 2 * skew) * (1 - fill), y, (sw + 2 * skew) * fill, barH); ctx.restore(); }
    }
    // tier ticks under the bar
    ctx.fillStyle = 'rgba(160,220,255,0.55)';
    for (const t of [C.integrityHigh, C.integrityLow]) { const tx = left ? x0 + barW * t / 100 : x0 + barW - barW * t / 100; ctx.fillRect(tx - 0.75, y + barH + 1, 1.5, 4); }
    // speed: thin segmented line + digital readout
    const sp = Math.hypot(o.vx, o.vy), spdR = clamp(sp / o.stats.topSpeed, 0, 1.4);
    const sy = y + barH + 6;
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(x0, sy, barW * 0.6, 2);
    ctx.fillStyle = spdR > 1.02 ? '#ffffff' : col; ctx.fillRect(left ? x0 : x0 + barW * 0.4 + barW * 0.6 * (1 - Math.min(1, spdR)), sy, barW * 0.6 * Math.min(1, spdR), 2);
    if (left) {} else {}
    ctx.font = fontPx(700, 9, MONO); ctx.textAlign = left ? 'right' : 'left'; ctx.fillStyle = spdR > 1.02 ? '#ffffff' : 'rgba(190,225,255,0.75)';
    if(o.skim>0)ctx.fillStyle='#9bffdc';
    ctx.fillText(`${o.skim>0?'SKIM':'SPD'} ${String(Math.round(sp)).padStart(4, '0')}`, left ? x0 + barW : x0, sy + 8);
    // labels
    ctx.font = fontPx(800, 11, MONO); ctx.textAlign = left ? 'left' : 'right'; ctx.fillStyle = col;
    ctx.fillText(playerName(w,i)+(w.mode==='tutorial'?(barW<120?'':' // CORE'):orbTag(o,barW)), left ? x0 : x0 + barW, top + 12);
    ctx.fillStyle = o.shattered ? (calm || Math.sin(clock * 13) > -0.3 ? '#ff6b88' : '#ffffff') : tierColor(o);
    ctx.textAlign = left ? 'right' : 'left'; ctx.font = fontPx(800, 12, MONO);
    ctx.fillText(String(Math.ceil(o.integrity)).padStart(3, '0') + '%', left ? x0 + barW : x0, top + 12);
    // chain pips (gold dots instead of text)
    if (o.chain > 0 && w.t - o.lastHitAt < 1.2) {
      const pips = Math.min(o.chain, 4);
      ctx.fillStyle = K.chain;
      for (let k = 0; k < pips; k++) {
        const px = left ? x0 + 4 + k * 10 : x0 + barW - 4 - k * 10;
        ctx.beginPath(); ctx.arc(px, sy + 6, 3.2, 0, TAU); ctx.fill();
      }
    }
  });
  // score plate
  const cx = V.W / 2, pw = scoreW - 12, ph = 34, py = top + 2, c = 9;
  ctx.beginPath(); ctx.moveTo(cx - pw / 2 + c, py); ctx.lineTo(cx + pw / 2 - c, py); ctx.lineTo(cx + pw / 2, py + c); ctx.lineTo(cx + pw / 2, py + ph - c);
  ctx.lineTo(cx + pw / 2 - c, py + ph); ctx.lineTo(cx - pw / 2 + c, py + ph); ctx.lineTo(cx - pw / 2, py + ph - c); ctx.lineTo(cx - pw / 2, py + c); ctx.closePath();
  ctx.fillStyle = 'rgba(4,8,16,0.8)'; ctx.fill(); ctx.strokeStyle = 'rgba(56,232,255,0.6)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.font = fontPx(900, 22, MONO);
  const tut = w.mode === 'tutorial', sl = tut ? Tut.step + 1 : w.scores[0], sr = tut ? TUT_STEPS.length : w.scores[1];
  ctx.textAlign = 'right'; ctx.fillStyle = orbColor(0); ctx.fillText(String(sl), cx - 9, py + 26);
  ctx.textAlign = 'center'; ctx.fillStyle = '#ffffff'; ctx.fillText(tut ? '/' : ':', cx, py + 25);
  ctx.textAlign = 'left'; ctx.fillStyle = tut ? '#8fa3bf' : orbColor(1); ctx.fillText(String(sr), cx + 9, py + 26);
  ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(160,215,245,0.7)'; ctx.font = fontPx(700, 8, MONO);
  ctx.fillText(w.mode === 'tutorial' ? 'DRILL' : `FT${CONFIG.match.winScore}`, cx, py + 9);
  // Mode label under the plate. It sits between the two speed readouts, so on a narrow (portrait)
  // screen fall back to short names instead of running into them.
  const label = n => w.mode === 'bot' ? `BOT // ${n(w.diffs[1])}` : w.mode === 'watch' ? `${n(w.diffs[0])} VS ${n(w.diffs[1])}`
    : w.mode === 'tutorial' ? 'TRAINING' : 'LOCAL 2P';
  let lbl = label(diffName);
  if (ctx.measureText(lbl).width > pw) lbl = label(d => d === 'hard' ? 'VET' : 'ROOK');
  ctx.fillText(lbl, cx, py + ph + 11);
}

function outlinedText(text, x, y, fill, rim, px) {
  ctx.lineJoin = 'round';
  ctx.lineWidth = px * 0.16; ctx.strokeStyle = 'rgba(3,4,10,0.95)'; ctx.strokeText(text, x, y);
  if (rim) { ctx.lineWidth = px * 0.07; ctx.strokeStyle = rim; ctx.strokeText(text, x, y); }
  ctx.fillStyle = fill; ctx.fillText(text, x, y);
}

function drawCenterMessages(w) {
  const cx = V.W / 2, cy = V.H * 0.36;
  ctx.textAlign = 'center'; ctx.globalCompositeOperation = 'source-over';
  if (w.phase === 'countdown') {
    const seg = CONFIG.match.countdown / 3, n = Math.max(1, Math.ceil(w.phaseTimer / seg));
    const age = n * seg - w.phaseTimer, sc = easeOutBack(clamp(age / 0.22, 0, 1), 2.2);
    ctx.save(); ctx.translate(cx, cy + 20); ctx.scale(Math.max(0.01, sc), Math.max(0.01, sc));
    ctx.globalAlpha = clamp(1.25 - age / seg, 0.3, 1);
    ctx.globalCompositeOperation = 'lighter';
    ctx.save(); ctx.scale(1, 0.8); glowAt('glow', '#7be8ff', 0, -36 / 0.8, 90, 0.5, V.dpr); ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
    ctx.font = '900 96px sans-serif'; outlinedText(String(n), 0, 0, '#ffffff', '#00e5ff', 96);
    ctx.restore();
    ctx.globalAlpha = 1;
    ctx.font = '800 14px sans-serif'; ctx.fillStyle = '#8fa3bf';
    ctx.fillText(`ROUND ${w.round}`, cx, cy - 64);
  } else if (w.goTimer > 0 && w.phase === 'play') {
    const age = 0.6 - w.goTimer, sc = easeOutBack(clamp(age / 0.18, 0, 1), 2.4) * (1 + 0.2 * clamp(age / 0.6, 0, 1));
    ctx.save(); ctx.translate(cx, cy + 20); ctx.scale(Math.max(0.01, sc), Math.max(0.01, sc));
    ctx.globalAlpha = clamp(w.goTimer / 0.3, 0, 1);
    ctx.globalCompositeOperation = 'lighter';
    ctx.save(); ctx.scale(1.6, 0.6); glowAt('glow', '#00e5ff', 0, -26 / 0.6, 110, 0.7, V.dpr); ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
    ctx.font = '900 76px sans-serif'; outlinedText('GO!', 0, 0, '#ffffff', '#00e5ff', 76);
    ctx.restore();
    if (Fx.goPulse > 0) {
      const t = 1 - Fx.goPulse;
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = Fx.goPulse * 0.6; ctx.strokeStyle = '#7be8ff'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx, cy - 6, 60 + t * Math.max(V.W, V.H) * 0.6, 0, TAU); ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.globalAlpha = 1;
  } else if ((w.phase === 'roundEnd' || w.phase === 'matchEnd') && w.ko) drawKoBanner(w, cx, cy);
}

// KO banner: dark band slides in, title slams down from 2.3x with overshoot, subtitle follows.
function drawKoBanner(w, cx, cy) {
  const age = w.phase === 'matchEnd' ? 9 : CONFIG.match.roundEnd - w.phaseTimer - 0.1;
  if (age < 0) return;
  const ring = w.ko.type === 'ringOut', kc = ring ? CONFIG.colors.rift : '#ff4d6d';
  const label = ring ? 'RING OUT' : 'CORE SHATTER';
  ctx.font = '900 64px sans-serif';
  const fs = Math.max(22, Math.min(64, 64 * (V.W * 0.86) / Math.max(1, ctx.measureText(label).width + 64 * 0.3)));
  const bt = easeOutCubic(clamp(age / 0.22, 0, 1)), top = cy - fs * 1.05, bh = fs * 2.0;
  ctx.save(); ctx.translate(-(1 - bt) * V.W, 0);
  ctx.globalAlpha = 0.66; ctx.fillStyle = '#04050c'; ctx.fillRect(0, top, V.W, bh);
  ctx.globalAlpha = 1; ctx.fillStyle = kc; ctx.fillRect(0, top, V.W, 2.5); ctx.fillRect(0, top + bh - 2.5, V.W, 2.5);
  ctx.restore();
  const p = clamp(age / 0.3, 0, 1), sc = 1 + 1.3 * (1 - easeOutBack(p, 2.0));
  ctx.save(); ctx.translate(cx, cy); ctx.scale(sc, sc); ctx.transform(1, 0, -0.14, 1, 0, 0);
  ctx.globalAlpha = clamp(age / 0.08, 0, 1);
  ctx.globalCompositeOperation = 'lighter';
  ctx.save(); ctx.scale(1, 0.3); glowAt('glow', kc, 0, -fs * 0.36 / 0.3, fs * 3.4, 0.75, V.dpr); ctx.restore();
  ctx.globalCompositeOperation = 'source-over';
  ctx.font = `900 ${fs}px sans-serif`;
  outlinedText(label, 0, 0, '#ffffff', kc, fs);
  ctx.restore();
  const sa = clamp((age - 0.16) / 0.2, 0, 1);
  if (sa > 0) {
    ctx.globalAlpha = sa; ctx.font = '800 20px sans-serif';
    outlinedText(`${playerName(w, w.ko.winner)} ${w.mode === 'tutorial' && w.ko.winner === 0 ? 'SCORE' : 'SCORES'}`, cx, cy + fs * 0.62 + (1 - sa) * 12, orbColor(w.ko.winner), null, 20);
  }
  ctx.globalAlpha = 1;
}

export function drawScreenUI(w) {
  drawOffscreenPointers(w);
  drawSticks(w);
  drawMinimap(w);
  if (w.phase !== 'menu') { drawHud(w); drawCenterMessages(w); }
  ctx.globalCompositeOperation = 'source-over';
  for (const f of Fx.flashes) {
    if (!f.on) continue;
    ctx.globalAlpha = f.alpha * (f.life / f.max); ctx.fillStyle = f.color; ctx.fillRect(0, 0, V.W, V.H);
  }
  ctx.globalAlpha = 1;
}
