import { ui, world } from '../state.js';
import { QL, QP, setQL } from './quality.js';
import { IF, Pool } from './particles.js';
import { Sfx } from '../audio.js';
import { DynRes } from './speed.js';
import { Vig } from './stage.js';
import { syncVfxUi } from '../ui/menu.js';
import { dbg } from '../main.js';

export const Settings = {
  quality: 'auto', level: 'high', reduceFlash: false, sound: true,
  load() {
    let saved = null;
    try { saved = JSON.parse(window.localStorage.getItem('neonOrb.vfx') || 'null'); } catch (_) { saved = null; }
    if (saved && typeof saved === 'object') {
      if (saved.quality === 'auto' || saved.quality === 'high' || saved.quality === 'low') this.quality = saved.quality;
      if (typeof saved.reduceFlash === 'boolean') this.reduceFlash = saved.reduceFlash;
      if (typeof saved.sound === 'boolean') this.sound = saved.sound;
    }
    if (!saved || typeof saved.reduceFlash !== 'boolean') {
      try { this.reduceFlash = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (_) { this.reduceFlash = false; }
    }
    this.level = this.quality === 'low' ? 'low' : 'high';
    applyQuality();
  },
  save() {
    try { window.localStorage.setItem('neonOrb.vfx', JSON.stringify({ quality: this.quality, reduceFlash: this.reduceFlash, sound: this.sound })); } catch (_) {}
  }
};
function applyQuality() {
  setQL(QP[Settings.level] || QP.high);
  if (Pool.n > QL.maxParticles) Pool.n = QL.maxParticles;
  Pool.cursor = 0;
  Vig.key = '';
}
export function setQuality(q) {
  if (q !== 'auto' && q !== 'high' && q !== 'low') return;
  Settings.quality = q; Settings.level = q === 'low' ? 'low' : 'high';
  Perf.resetAuto(); if (q !== 'auto') DynRes.reset(); applyQuality(); Settings.save();
}
export function setReduceFlash(b) { if(b)IF.on=false; Settings.reduceFlash = !!b; Settings.save(); }
export function setSound(b) { Settings.sound = !!b; Settings.save(); Sfx.setEnabled(Settings.sound); }

// Frame-time monitor. Auto quality drops to Low when the average frame interval stays above
// ~20 ms for ~2 s of play (four 0.5 s windows in a row). It never climbs back by itself.
export const Perf = {
  last: 0, win: 0, winN: 0, slowWins: 0,
  sumDt: 0, sumWork: 0, n: 0, maxWork: 0,
  frame(now, workMs) {
    const dt = this.last ? (now - this.last) / 1000 : 0;
    this.last = now; this.lastDt = dt;
    if (dt <= 0 || dt > 0.25) return;                       // tab switch / pause: ignore
    this.sumDt += dt; this.sumWork += workMs; this.n++; if (workMs > this.maxWork) this.maxWork = workMs;
    if (Settings.quality !== 'auto' || Settings.level === 'low') return;
    if (ui.menuOpen || world.phase === 'menu' || dbg.paused) { this.win = 0; this.winN = 0; this.slowWins = 0; return; }
    this.win += dt; this.winN++;
    if (this.win >= 0.5) {
      const avg = this.win / this.winN;
      this.slowWins = avg > 0.020 ? this.slowWins + 1 : 0;
      this.win = 0; this.winN = 0;
      if (this.slowWins >= 4) { Settings.level = 'low'; applyQuality(); if (typeof syncVfxUi === 'function') syncVfxUi(); }
    }
  },
  resetAuto() { this.win = 0; this.winN = 0; this.slowWins = 0; },
  reset() { this.sumDt = 0; this.sumWork = 0; this.n = 0; this.maxWork = 0; this.resetAuto(); },
  stats() {
    const n = Math.max(1, this.n);
    return { frames: this.n, avgFrameMs: +(this.sumDt / n * 1000).toFixed(2), avgWorkMs: +(this.sumWork / n).toFixed(2),
      maxWorkMs: +this.maxWork.toFixed(2), level: Settings.level, quality: Settings.quality, particles: Pool.n };
  }
};

// ---- Photosensitivity: full-screen flashes (and impact frames) share one budget of 3 per second.
export const FlashGate = {
  ts: [-99, -99, -99], i: 0,
  take() {
    const now = performance.now() / 1000;                     // wall-clock, not frame time: the limit is about real seconds
    if (now - this.ts[this.i] < 1.05) return false;          // oldest of the last three is < 1 s old (small margin)
    this.ts[this.i] = now; this.i = (this.i + 1) % 3;
    return true;
  }
};
