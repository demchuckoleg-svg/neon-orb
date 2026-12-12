import { CONFIG, STEP } from './config.js';
import { clamp, lerp } from './math.js';
import './sim/track.js';
import './sim/world.js';
import './sim/nav.js';
import { startRound } from './sim/orbs.js';
import './sim/movement.js';
import './sim/combat.js';
import './sim/surfaces.js';
import './sim/ai.js';
import { stepWorld } from './sim/step.js';
import { ui, world } from './state.js';
import { Input } from './input.js';
import { RP, tickClock } from './render/core.js';
import { QL } from './render/quality.js';
import { Perf, Settings, setQuality, setReduceFlash, setSound } from './render/settings.js';
import './render/colors.js';
import { FxDbg, IF, Pool } from './render/particles.js';
import { Fx } from './render/fx.js';
import { Cam, CamFx, PostFx } from './render/camera.js';
import { Sfx } from './audio.js';
import { DynRes } from './render/speed.js';
import './render/stage.js';
import './render/arena.js';
import './render/tech.js';
import './render/orbs.js';
import './render/hud.js';
import { render } from './render/render.js';
import { $, beginMatch, menuState, paintAtlas, resize, route, setMenu, syncVfxUi, updateHelp } from './ui/menu.js';
import { buildTuning } from './ui/tuning.js';
import { lastPhase, syncDom } from './ui/endcard.js';
import { Tut } from './tutorial.js';

// =====================================================================
//  MAIN LOOP — fixed 120 Hz accumulator, then render
// =====================================================================
export const dbg = { paused: false, log: [] };
function drainEvents() {
  const ev = world.events;
  if (!ev.length) return;
  for (const e of ev) { dbg.log.push(e); }
  if (dbg.log.length > 2000) dbg.log.splice(0, dbg.log.length - 2000);
  if (world.mode === 'tutorial') Tut.consume(ev);
  Fx.consume(ev);
  Sfx.consume(ev);
  ev.length = 0;
}
function simStep() {
  Input.step(STEP);
  const tut = world.mode === 'tutorial';
  if (tut) Tut.input(Input.out[1]);
  stepWorld(world, Input.out, STEP);
  if (tut) Tut.tick(STEP);
}

// One bad frame must not flood the console or freeze the game: catch, log the first error once,
// and show a small on-screen note (count + first message) so it can be reported.
const errState = { count: 0, first: '' };
function reportError(err) {
  errState.count++;
  if (errState.count === 1) {
    errState.first = String((err && err.message) || err).slice(0, 160);
    console.error(err);
  }
  if (errState.count === 1 || errState.count % 120 === 0) {
    const el = $('errbar');
    el.textContent = `Error ×${errState.count}: ${errState.first}`;
    el.classList.remove('hidden');
  }
}

let acc = 0, lastT = performance.now();
export function resetLoopClock() { acc = 0; lastT = performance.now(); }
function frame(now) {
  requestAnimationFrame(frame);
  const t0 = performance.now();
  try { tick(now); } catch (err) { reportError(err); }
  if(ui.menuOpen||world.phase==='matchEnd')return;
  try { Perf.frame(now, performance.now() - t0); DynRes.frame(Perf.lastDt); } catch (_) {}
}
function tick(now) {
  const dt = clamp((now - lastT) / 1000, 0, 0.1);
  lastT = now; tickClock(dt);
  try { Sfx.update(world, dt); } catch (_) {}
  if(ui.menuOpen){if(route&&!Settings.reduceFlash)paintAtlas();return;}
  if(world.phase==='matchEnd'&&lastPhase==='matchEnd')return;
  if (!dbg.paused && !ui.menuOpen && world.phase !== 'menu') {
    Input.pollPads();
    acc += dt * (world.mode === 'watch' ? ui.speed : 1);
    let n = 0;
    while (acc >= STEP && n < CONFIG.sim.maxSubsteps) { simStep(); acc -= STEP; n++; }
    if (acc >= STEP) acc = 0;                         // spiral-of-death guard
  }
  const alpha = (dbg.paused || ui.menuOpen) ? 1 : clamp(acc / STEP, 0, 1);
  for (const o of world.orbs) { RP[o.id].x = lerp(o.px, o.x, alpha); RP[o.id].y = lerp(o.py, o.y, alpha); }
  drainEvents();
  Fx.update(world, dt, world.hitStop > 0);
  Cam.update(world, dt);
  render(world);
  syncDom();
  Tut.sync();
}

// =====================================================================
//  DEBUG HOOK
// =====================================================================
window.__neon = {
  CONFIG, Fx, Cam, Input, stepWorld,
  get world() { return world; },
  get log() { return dbg.log; },
  clearLog() { dbg.log.length = 0; },
  pause(b = true) { dbg.paused = !!b; },
  startMatch(mode = 'bot', diff = 'easy', map) { menuState.mode = mode; if (mode === 'watch') menuState.matchup = diff.includes('-') ? diff : diff + '-' + diff; else menuState.diff = diff; if (map) menuState.map = map; beginMatch(); },
  tutorial: Tut, startTutorial() { Tut.start(); },
  get speed() { return ui.speed; },
  startRound() { startRound(world); },
  skipCountdown() { if (world.phase === 'countdown') world.phaseTimer = 0.0001; },
  forcePlay() { world.phase = 'play'; world.goTimer = 0; world.hitStop = 0; world.timeScale = 1; world.ko = null; for (const o of world.orbs) o.alive = true; },
  setIntegrity(id, v) { const o = world.orbs[id]; o.integrity = v; o.shattered = v <= 0; },
  teleport(id, x, y, vx = 0, vy = 0) { const o = world.orbs[id]; o.x = o.px = x; o.y = o.py = y; o.vx = vx; o.vy = vy; o.lockoutTimer = 0; o.snapCooldown = 0; Cam.snap(); },
  hold(id, x, y, mag = 1) { Input.override[id] = (x === null) ? null : { x, y, mag }; },
  headOn(speed = 2400, gap = 1200) {
    this.forcePlay();
    const A = world.arena;
    this.teleport(0, A.cx - gap / 2, A.cy, speed, 0); this.teleport(1, A.cx + gap / 2, A.cy, -speed, 0);
    this.hold(0, 1, 0); this.hold(1, -1, 0);
  },
  ringOutTest(id = 1) {
    this.forcePlay();
    const A = world.arena;
    this.teleport(1 - id, A.cx, A.cy + 300, 0, 0);
    this.teleport(id, A.cx, 260, 0, -1800);
    this.hold(id, 0, -1);
  },
  stepN(n) { for (let i = 0; i < n; i++) simStep(); drainEvents(); },
  // VFX debug/settings (render-side only)
  vfx: {
    setQuality(q) { setQuality(q); syncVfxUi(); }, setReduceFlash(b) { setReduceFlash(b); syncVfxUi(); },
    get settings() { return { quality: Settings.quality, level: Settings.level, reduceFlash: Settings.reduceFlash, sound: Settings.sound }; },
    setSound(b) { setSound(b); syncVfxUi(); }, sfx: Sfx,
    freeze(b = true) { FxDbg.freeze = !!b; FxDbg.pending = 0; }, advance(s) { FxDbg.pending += s; },
    perf() { return Perf.stats(); }, resetPerf() { Perf.reset(); }, dynres: DynRes, CamFx, PostFx, qlSet(k, v) { QL[k] = v; },
    state() { return { particles: Pool.n, impactFrame: IF.on, trauma: Fx.trauma, flashes: Fx.flashes.filter(f => f.on).length,
      rings: Fx.rings.filter(r => r.on).length, texts: Fx.texts.filter(t => t.on).length }; }
  },
  snapshot() { return world.orbs.map(o => ({ id: o.id, x: o.x, y: o.y, vx: o.vx, vy: o.vy, integrity: o.integrity, shattered: o.shattered, alive: o.alive, lockout: o.lockoutTimer })); }
};

// =====================================================================
//  BOOT
// =====================================================================
Settings.load();
buildTuning();
updateHelp();
syncVfxUi();
resize();
setMenu(true);
requestAnimationFrame(frame);

// Installed-app support: register the offline cache on the built, hosted game only
// (not in `npm run dev`, and not when the file is opened from disk).
if (import.meta.env.PROD && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
