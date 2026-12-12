import { CONFIG } from '../config.js';
import { drive, endSkim, pushEvent, restorePrisms, transit, updateSkim } from './track.js';
import { startRound } from './orbs.js';
import { steerOrb } from './movement.js';
import { applyBoosts, checkRingOut, depenetrate, moveAndCollide } from './surfaces.js';
import { aiInput } from './ai.js';

// ---- The portable entry point -----------------------------------------------
// inputs: [{x,y,mag}, {x,y,mag}] unit-vector stick per orb (+ optional `override` flag to bypass AI).
const _aiOut = [{ x: 0, y: 0, mag: 0, noRush: false }, { x: 0, y: 0, mag: 0, noRush: false }];
export function stepWorld(w, inputs, dtReal) {
  const M = CONFIG.match;
  w.tick++;
  if (w.phase === 'menu'||w.phase==='matchEnd'||w.phase==='tutReset') return;

  if (w.phase === 'countdown') {
    w.phaseTimer -= dtReal;
    if (w.phaseTimer <= 0) {
      w.phase = 'play'; w.goTimer = 0.6;
      pushEvent(w, { type: 'roundGo', round: w.round });
    }
  } else if (w.phase === 'roundEnd') {
    w.phaseTimer -= dtReal;
    if (w.phaseTimer <= 0) {
      // The tutorial sets up its own drills: it picks up from 'tutReset' instead of a normal new round.
      if (w.mode === 'tutorial') { w.phase = 'tutReset'; return; }
      if (w.matchWinner >= 0) w.phase = 'matchEnd'; else startRound(w);
    }
  }
  if (w.phase==='matchEnd')return;
  if (w.goTimer > 0) w.goTimer -= dtReal;

  w.timeScale = (w.phase === 'roundEnd' && w.phaseTimer > M.roundEnd - M.koSlowmoDur) ? M.koSlowmo : 1;
  const dt = dtReal * w.timeScale;
  for (const o of w.orbs) { o.px = o.x; o.py = o.y; }
  if (w.phase === 'countdown' || w.phase === 'menu') return;

  if (w.hitStop > 0) { w.hitStop = Math.max(0, w.hitStop - dtReal); return; }
  w.t += dt;

  for (const o of w.orbs) {
    if (!o.alive) continue;
    let inp = inputs[o.id];
    if (o.ai && !(inp && inp.override)) { aiInput(w, o, _aiOut[o.id], dt); inp = _aiOut[o.id]; }
    o.inX = inp.x; o.inY = inp.y; o.inMag = inp.mag;
    if(w.phase==='play')updateSkim(w,o,dt);
    else endSkim(o);
    steerOrb(w, o, inp, dt);
  }
  if(w.phase==='play'){
    restorePrisms(w,dt);
    for(const o of w.orbs)drive(w,o,dt);
  }
  moveAndCollide(w, dt);
  if(w.phase==='play')for(const o of w.orbs)transit(w,o);
  depenetrate(w);
  checkRingOut(w);
  applyBoosts(w, dt);

  for (const r of w.rails) if (r.flash > 0) r.flash = Math.max(0, r.flash - dt * 3.5);
  for (const b of w.bumpers) if (b.flash > 0) b.flash = Math.max(0, b.flash - dt * 4);
  for (const p of w.pillars) if (p.flash > 0) p.flash = Math.max(0, p.flash - dt * 3.5);
  for (const m of w.monoliths) if (m.flash > 0) m.flash = Math.max(0, m.flash - dt * 3.5);
  for (const s of w.walls) if (s.flash > 0) s.flash = Math.max(0, s.flash - dt * 3.5);
}
