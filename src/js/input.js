import { CONFIG } from './config.js';
import { clamp, wrapPi } from './math.js';
import { canvas, ui, world } from './state.js';
import { RT, V } from './render/core.js';
import { Cam } from './render/camera.js';
import { $, setMenu } from './ui/menu.js';

   // other modules can read `world` but only this module can reassign it

export const Input = {
  sticks: [0, 1].map(() => ({ active: false, pointerId: null, ox: 0, oy: 0, cx: 0, cy: 0, dx: 0, dy: 0, mag: 0, lastX: 0, lastY: 0, lastT: 0, flickT: 0, flickX: 0, flickY: 0 })),
  keys: {},
  kb: [0, 1].map(() => ({ ang: 0, mag: 0, idle: 99 })),
  pad: [{ x: 0, y: 0, mag: 0 }, { x: 0, y: 0, mag: 0 }],
  padOrder: [],
  mouse: { active: false, x: 0, y: 0, lastX: 0, lastY: 0, lastT: 0, flickT: 0, flickX: 0, flickY: 0 },
  out: [{ x: 0, y: 0, mag: 0, override: false, flick: false, flickX: 0, flickY: 0 }, { x: 0, y: 0, mag: 0, override: false, flick: false, flickX: 0, flickY: 0 }],
  override: [null, null],
  touchSeen: false,

  reset() {
    for (const s of this.sticks) { s.active = false; s.pointerId = null; s.dx = s.dy = s.mag = 0; s.flickT = 0; }
    for (const k of this.kb) { k.mag = 0; k.idle = 99; }
    this.mouse.active = false; this.mouse.flickT = 0;
    this.keys = {};
  },

  padsOff: false,
  pollPads() {
    // Embedded frames (e.g. the Claude app viewer) may block the Gamepad API by permissions policy:
    // getGamepads() then throws on every call. Try once, and turn pads off for good if it throws.
    let pads = [];
    if (!this.padsOff && navigator.getGamepads) {
      try { pads = navigator.getGamepads() || []; } catch (_) { this.padsOff = true; pads = []; }
    }
    for (const gp of pads) if (gp && gp.connected && !this.padOrder.includes(gp.index)) this.padOrder.push(gp.index);
    this.padOrder = this.padOrder.filter(i => pads[i] && pads[i].connected);
    const dz = CONFIG.input.padDeadzone;
    for (let p = 0; p < 2; p++) {
      const gp = pads[this.padOrder[p]], v = this.pad[p];
      v.x = v.y = v.mag = 0;
      if (!gp) continue;
      const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0, m = Math.hypot(ax, ay);
      if (m > dz) { const mm = Math.min(1, (m - dz) / (1 - dz)); v.x = ax / m; v.y = ay / m; v.mag = mm; }
    }
  },

  // One fixed sim step of input processing: keyboard virtual stick rotates at a capped rate.
  step(dt) {
    const k = this.keys, two = world.mode === '2p';
    for (let p = 0; p < 2; p++) {
      let rx = 0, ry = 0;
      if (p === 0) {
        if (k.KeyW || (!two && k.ArrowUp)) ry -= 1; if (k.KeyS || (!two && k.ArrowDown)) ry += 1;
        if (k.KeyA || (!two && k.ArrowLeft)) rx -= 1; if (k.KeyD || (!two && k.ArrowRight)) rx += 1;
      } else if (two) {
        if (k.ArrowUp) ry -= 1; if (k.ArrowDown) ry += 1; if (k.ArrowLeft) rx -= 1; if (k.ArrowRight) rx += 1;
      }
      const kb = this.kb[p], rm = Math.hypot(rx, ry);
      if (rm > 0) {
        const tgt = Math.atan2(ry, rx);
        if (kb.mag === 0 && kb.idle > CONFIG.input.kbIdleReset) kb.ang = tgt;
        else {
          const diff = wrapPi(tgt - kb.ang), maxStep = CONFIG.input.kbTurnRate * dt;
          kb.ang += Math.abs(diff) >= CONFIG.move.snapMinAngle || Math.abs(diff) <= maxStep ? diff : Math.sign(diff || 1) * maxStep;
        }
        kb.mag = 1; kb.idle = 0;
      } else { kb.mag = 0; kb.idle += dt; }

      const o = this.out[p], st = this.sticks[p];
      if (st.flickT > 0) st.flickT = Math.max(0, st.flickT - dt);
      if (p === 0 && this.mouse.flickT > 0) this.mouse.flickT = Math.max(0, this.mouse.flickT - dt);
      o.flick = st.flickT > 0; o.flickX = st.flickX; o.flickY = st.flickY;
      const ov = this.override[p];
      if (ov) { o.x = ov.x; o.y = ov.y; o.mag = ov.mag; o.override = true; o.flick = false; continue; }
      o.override = false;
      if (st.active && st.mag > 0) { if (p === 0) this.mouse.active = false; o.x = st.dx; o.y = st.dy; o.mag = st.mag; }
      else if (this.pad[p].mag > 0) { if (p === 0) this.mouse.active = false; o.x = this.pad[p].x; o.y = this.pad[p].y; o.mag = this.pad[p].mag; }
      else if (kb.mag > 0) { if (p === 0) this.mouse.active = false; o.x = Math.cos(kb.ang); o.y = Math.sin(kb.ang); o.mag = 1; }
      else if (p === 0 && this.mouse.active) {
        const orb = world.orbs[0];
        const sx = (orb.x - Cam.x) * RT.z + V.W / 2 + RT.ox, sy = (orb.y - Cam.y) * RT.z + V.H / 2 + RT.oy;
        const dx = this.mouse.x - sx, dy = this.mouse.y - sy, d = Math.hypot(dx, dy);
        if (d > 14) { o.x = dx / d; o.y = dy / d; o.mag = clamp((d - 14) / 96, 0, 1); }
        else { o.x = 0; o.y = 0; o.mag = 0; }
        if (this.mouse.flickT > 0) { o.flick = true; o.flickX = this.mouse.flickX; o.flickY = this.mouse.flickY; }
      }
      else { o.x = 0; o.y = 0; o.mag = 0; }
    }
  }
};

function stickVec(s) {
  const ox = s.cx - s.ox, oy = s.cy - s.oy, d = Math.hypot(ox, oy);
  if (d < 4) { s.dx = s.dy = s.mag = 0; } else { s.dx = ox / d; s.dy = oy / d; s.mag = Math.min(d / CONFIG.input.stickRadius, 1); }
}
canvas.addEventListener('pointerdown', e => {
  if (ui.menuOpen || world.phase === 'menu' || world.mode === 'watch') return;
  if (e.pointerType === 'mouse') {
    const m = Input.mouse;
    m.active = true; m.x = m.lastX = e.clientX; m.y = m.lastY = e.clientY;
    m.lastT = e.timeStamp || performance.now();
    return;
  }
  Input.touchSeen = true;
  const p = (world.mode === '2p' && e.clientX >= window.innerWidth / 2) ? 1 : 0;
  const s = Input.sticks[p];
  if (s.active) return;
  try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  s.active = true; s.pointerId = e.pointerId; s.ox = s.cx = s.lastX = e.clientX; s.oy = s.cy = s.lastY = e.clientY;
  s.lastT = e.timeStamp || performance.now(); s.flickT = 0;
  stickVec(s);
});
canvas.addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse') {
    if (ui.menuOpen || world.phase === 'menu') return;
    const m = Input.mouse;
    let evs = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
    if (!evs || !evs.length) evs = [e];
    for (let i = 0; i < evs.length; i++) {
      const ev = evs[i];
      if (!m.active && Math.hypot(ev.clientX - m.lastX, ev.clientY - m.lastY) < 4) continue;
      m.active = true; m.x = ev.clientX; m.y = ev.clientY;
      const t = ev.timeStamp || performance.now(), dt = (t - m.lastT) / 1000;
      if (dt < 0.012) continue;
      const vx = ev.clientX - m.lastX, vy = ev.clientY - m.lastY, dist = Math.hypot(vx, vy);
      if (dt < 0.08 && dist > 14 && dist / dt > 1200) {
        const orb = world.orbs[0];
        const sx = (orb.x - Cam.x) * RT.z + V.W / 2 + RT.ox, sy = (orb.y - Cam.y) * RT.z + V.H / 2 + RT.oy;
        const ox = m.x - sx, oy = m.y - sy, od = Math.hypot(ox, oy);
        const fx = vx / dist, fy = vy / dist;
        if (od > 20 && (fx * ox + fy * oy) / od > 0.45) { m.flickT = 0.09; m.flickX = fx; m.flickY = fy; }
      }
      m.lastX = ev.clientX; m.lastY = ev.clientY; m.lastT = t;
    }
    return;
  }
  const s = Input.sticks.find(q => q.active && q.pointerId === e.pointerId);
  if (!s) return;
  // getCoalescedEvents() may be missing or return [] (Safari / synthetic events): fall back to the event.
  let evs = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
  if (!evs || !evs.length) evs = [e];
  const R = CONFIG.input.stickRadius;
  for (let i = 0; i < evs.length; i++) {
    const ev = evs[i];
    s.cx = ev.clientX; s.cy = ev.clientY;
    const ox = s.cx - s.ox, oy = s.cy - s.oy, d = Math.hypot(ox, oy);
    if (d > R) { const pull = d - R; s.ox += ox / d * pull; s.oy += oy / d * pull; }   // anchor-follow
    // Flick velocity is measured against a sample >=12 ms old (coalesced samples are only 1-4 ms apart,
    // so per-sample deltas never clear the distance floor). Only count it when the finger moves *out*
    // along the stick direction: snapping the thumb back to the anchor to coast must not read as a
    // reverse flick.
    const t = ev.timeStamp || performance.now(), dt = (t - s.lastT) / 1000;
    if (dt < 0.012) continue;
    const vx = ev.clientX - s.lastX, vy = ev.clientY - s.lastY, dist = Math.hypot(vx, vy);
    if (dt < 0.08 && dist > 10 && dist / dt > 950) {
      const fx = vx / dist, fy = vy / dist, sx = s.cx - s.ox, sy = s.cy - s.oy, sd = Math.hypot(sx, sy);
      if (sd > R * 0.5 && (fx * sx + fy * sy) / sd > 0.5) { s.flickT = 0.09; s.flickX = fx; s.flickY = fy; }
    }
    s.lastX = ev.clientX; s.lastY = ev.clientY; s.lastT = t;
  }
  stickVec(s);
});
canvas.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') Input.mouse.active = false; });
function endStick(e) {
  const s = Input.sticks.find(q => q.active && q.pointerId === e.pointerId);
  if (!s) return;
  s.active = false; s.pointerId = null; s.dx = s.dy = s.mag = 0;
}
canvas.addEventListener('pointerup', endStick);
canvas.addEventListener('pointercancel', endStick);
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('lostpointercapture',endStick);
window.addEventListener('keydown', e => {
  if($('sheet').open)return;
  if(e.code==='Escape'&&!e.repeat){
    if($('tuning-panel').classList.contains('open'))$('tuning-panel').classList.remove('open');
    else if(!ui.menuOpen)setMenu(true);
    else if(!$('btn-resume').classList.contains('hidden'))setMenu(false);
    return;
  }
  if(ui.menuOpen||e.target.matches('input'))return;
  Input.keys[e.code]=true;
  if(e.code.startsWith('Arrow')) e.preventDefault();
});
window.addEventListener('keyup', e => { Input.keys[e.code] = false; });
function autoPause(){
  Input.reset();
  if(!ui.menuOpen && world.phase!=='matchEnd')setMenu(true);
}
window.addEventListener('blur', autoPause);
document.addEventListener('visibilitychange',()=>{if(document.hidden)autoPause()});

document.addEventListener('touchmove', e => {
  if (e.target.closest && e.target.closest('#tuning-panel, #menu, #sheet')) return;
  e.preventDefault();
}, { passive: false });
['gesturestart', 'gesturechange', 'gestureend'].forEach(t => document.addEventListener(t, e => e.preventDefault()));
