import { createWorld, makeAI } from './sim/world.js';
import { addSegment, placeOrbs } from './sim/orbs.js';
import { setWorld, ui, world } from './state.js';
import { Input } from './input.js';
import { Fx } from './render/fx.js';
import { Cam, CamFx } from './render/camera.js';
import { $, setMenu } from './ui/menu.js';
import { resetLoopClock } from './main.js';

// =====================================================================
//  TUTORIAL — five combat drills on the Classic arena.
//  Runs on the normal sim: it only places orbs, steers the dummy and
//  reads world.events. Drill 5 swaps the dummy for a Rookie bot.
// =====================================================================
export const TUT_STEPS = [
  { title: 'Build speed', goal: 1.2, timed: true,
    text: '<b>Drag and hold</b> to accelerate (or keep the cursor away from your orb, or hold WASD / arrows), then <b>steer in a wide circle</b> around the middle so a wall never stops you. Stay above <b>85% of top speed</b> until the bar fills. The purple rifts are <b>sealed</b> for the first two drills.' },
  { title: 'Air-Kick Snap', goal: 3,
    text: 'At speed, <b>flick hard the opposite way</b>: swipe back, whip the cursor behind your orb, or tap the opposite key. You reverse on the spot and keep most of your speed. <b>Snap 3 times.</b>' },
  { title: 'Dominant hit', goal: 3,
    text: 'The orb carrying <b>more momentum into the hit</b> wins it. The loser takes heavy damage and gets launched. A white tether warns of an even clash. <b>Ram the dummy at speed 3 times.</b> The rifts are <b>open</b> from here on: falling in costs the round.' },
  { title: 'Rush combo', goal: 2,
    text: 'The dummy now charges you. Right after any hit, <b>keep steering at it</b>: your orb whips back in like a comet and curves after it. The ring around your orb turns gold when the rush is ready. <b>Land 2 chained follow-up hits.</b>' },
  { title: 'Finish it', goal: 1,
    text: 'A sparring bot with a cracked core. Drain it to <b>0%</b> so it <b>shatters</b>, then land one more <b>clean hit</b> or slam it into a wall. A <b>purple rift</b> works too.' }
];
export const Tut = {
  step: 0, count: 0, prog: 0, done: false, doneT: 0, pause: 0, skipped: false, stuckT: 0,
  note: '', noteCls: '', noteT: 0, dirty: true, shown: -1,
  start() {
    resetLoopClock();
    setWorld(createWorld('tutorial', 'easy', 'classic'));
    world.round = 1;
    this.step = 0; this.skipped = false;
    Input.reset();
    this.setup(false);
    setMenu(false);
  },
  // Drills 1–2 have no opponent and teach movement only, so the rifts are sealed with a wall
  // across each mouth: the first thing a new player tries (hold one direction) must not lose.
  seal(on) {
    const w = world, A = w.arena;
    w.statics = w.statics.filter(c => !c.seal);
    for (const r of w.rifts) {
      r.sealed = on;
      if (!on) continue;
      const pt = q => r.side === 'top' ? [q, 0] : r.side === 'bottom' ? [q, A.h] : r.side === 'left' ? [0, q] : [A.w, q];
      const a = pt(r.p0), b = pt(r.p1), seg = addSegment(w, a[0], a[1], b[0], b[1], 'wall', null);
      seg.ref = seg; seg.flash = 0; seg.seal = true;
    }
  },
  // Place both orbs for the current drill. keep=true after a reset keeps the drill's progress.
  setup(keep) {
    const w = world, S = this.step, A = w.arena, P = w.orbs[0], D = w.orbs[1];
    this.seal(S < 2);
    D.ai = S === 4 ? makeAI(w, 'easy') : null;
    placeOrbs(w);
    w.phase = 'play'; w.phaseTimer = 0; w.ko = null; w.hitStop = 0; w.timeScale = 1; w.goTimer = keep ? 0 : 0.6;
    w.scores = [0, 0]; w.matchWinner = -1;
    const put = (o, x, y) => { o.x = o.px = A.cx + x; o.y = o.py = A.cy + y; o.vx = o.vy = 0; };
    put(P, S >= 2 ? -800 : -700, 0);
    put(D, S === 2 ? 420 : S >= 3 ? 700 : 0, 0);
    D.alive = S >= 2;                     // drills 1–2 have no opponent
    if (S === 4) D.integrity = 30;
    if (!keep) { this.count = 0; this.prog = 0; this.note = ''; }
    this.stuckT = 0;
    this.done = false; this.doneT = 0; this.pause = 0;
    Fx.clear(); CamFx.focus = CamFx.boost = CamFx.ko = CamFx.letter = 0; Cam.snap();
    this.dirty = true;
  },
  // Dummy steering for drills 3 and 4 (drill 5 uses the bot AI).
  input(out) {
    const w = world, P = w.orbs[0], D = w.orbs[1], A = w.arena;
    out.x = out.y = out.mag = 0; out.flick = false; out.override = false;
    if (!D.alive || D.ai || w.phase !== 'play') return;
    if (this.step === 2) {                // slow orbit around the middle: an easy moving target
      const a = Math.atan2(D.y - A.cy, D.x - A.cx) + 0.55;
      const tx = A.cx + Math.cos(a) * 420 - D.x, ty = A.cy + Math.sin(a) * 420 - D.y, d = Math.hypot(tx, ty) || 1;
      out.x = tx / d; out.y = ty / d; out.mag = 0.24;
    } else if (this.step === 3 && this.pause <= 0) {   // charge the player; pause briefly after each hit
      // a fixed, moderate charge (not a share of top speed) so the drill stays learnable at any tuning
      const tx = P.x - D.x, ty = P.y - D.y, d = Math.hypot(tx, ty) || 1;
      out.x = tx / d; out.y = ty / d; out.mag = Math.min(0.95, 1500 / D.stats.topSpeed);
    }
  },
  // Once per sim step, after stepWorld.
  tick(dt) {
    const w = world, P = w.orbs[0], D = w.orbs[1];
    if (w.phase === 'tutReset') { if (this.done) this.next(); else this.setup(true); return; }
    if (this.noteT > 0 && (this.noteT -= dt) <= 0) { this.note = ''; this.dirty = true; }
    if (w.phase !== 'play') return;
    if (this.pause > 0) this.pause -= dt;
    if (this.step < 4) {                  // drills 1–4: nobody wears down; the dummy visibly regenerates
      P.integrity = 100; P.shattered = false;
      if (D.integrity < 100) D.integrity = Math.min(100, D.integrity + 35 * dt);
      D.shattered = false;
    }
    if (this.done) { if ((this.doneT -= dt) <= 0) this.next(); return; }
    if (this.step === 0) {
      const sp = Math.hypot(P.vx, P.vy);
      if (sp >= 0.85 * P.stats.topSpeed) {
        this.prog = Math.min(1, this.prog + dt / TUT_STEPS[0].goal); this.dirty = true;
        if (this.prog >= 1) this.complete();
      }
      // Stuck hint: steering hard but slow (pinned on a wall, or a dead-straight line into one) for a second.
      this.stuckT = Input.out[0].mag > 0.5 && sp < 0.5 * P.stats.topSpeed ? this.stuckT + dt : 0;
      if (this.stuckT > 1 && this.noteT <= 0) { this.say('A wall stopped you. Steer around in a circle instead.', 'warn', 3); this.stuckT = -2; }
    }
  },
  consume(ev) {
    for (const e of ev) {
      const t = e.type, S = this.step;
      if (t === 'coreShatter' || t === 'ringOut') {
        if (e.b === 0) this.say(t === 'ringOut' ? 'You fell into a rift. Resetting…' : 'Your core shattered. Resetting…', 'bad', 3);
        else if (S === 4 && !this.done) { this.count = 1; this.complete(); }
        else if (!this.done) this.say('Dummy knocked out. It will respawn.', 'warn', 3);
        continue;
      }
      if (this.done) continue;
      if (S === 1) { if ((t === 'snap' || t === 'railKick') && e.a === 0) this.bump('Snap!'); }
      else if (S === 2) {
        if (t === 'dominantHit' && e.a === 0) this.bump('Dominant hit!');
        else if (t === 'clash') this.say('Clash: too even. Come in faster.', 'warn', 2);
        else if (t === 'dominantHit') this.say('It out-muscled you. Build speed first.', 'warn', 2);
        else if (t === 'graze') this.say('Only a graze. Hit it harder.', 'warn', 2);
      } else if (S === 3) {
        const hit = t === 'dominantHit' || t === 'clash';
        if (hit) this.pause = 0.7;
        // the hit's chain for the player: dominantHit reports the winner's, clash reports both
        const chain = t === 'dominantHit' ? (e.a === 0 ? e.chain : 0) : t === 'clash' ? (e.a === 0 ? e.chainA : e.chainB) : 0;
        if (chain >= 1) this.bump('Chained hit!');
        else if (t === 'reboundSnap' && e.a === 0) this.say('Rush! Stay on it.', 'good', 1.2);
        else if (hit) this.say('Keep steering at it!', 'warn', 1.2);
      } else if (S === 4 && t === 'shatterEnter' && e.a === 1) this.say('Core shattered! One clean hit finishes it.', 'good', 5);
    }
  },
  bump(msg) {
    this.count++;
    this.prog = Math.min(1, this.count / TUT_STEPS[this.step].goal);
    this.say(msg, 'good', 1.2);
    if (this.count >= TUT_STEPS[this.step].goal) this.complete();
  },
  complete() {
    this.done = true; this.doneT = 1.6; this.prog = 1;
    this.say(this.step === TUT_STEPS.length - 1 ? 'Course complete!' : 'Drill complete!', 'good', 99);
  },
  next() {
    if (this.step >= TUT_STEPS.length - 1) return this.finish();
    this.step++; this.setup(false);
  },
  finish() {
    world.phase = 'matchEnd'; world.matchWinner = 0; this.dirty = true;
  },
  skip() {
    if (this.step >= TUT_STEPS.length - 1) { this.skipped = !this.done; this.finish(); }
    else this.next();
  },
  say(text, cls, t) { this.note = text; this.noteCls = cls; this.noteT = t; this.dirty = true; },
  sync() {
    const el = $('tut'), show = world.mode === 'tutorial' && !ui.menuOpen && world.phase !== 'matchEnd';
    if (el.classList.contains('hidden') === show) el.classList.toggle('hidden', !show);
    if (!show || !this.dirty) return;
    this.dirty = false;
    const S = TUT_STEPS[this.step], last = this.step === TUT_STEPS.length - 1;
    if (this.shown !== this.step) {
      this.shown = this.step;
      $('tut-step').textContent = `Drill ${this.step + 1} / ${TUT_STEPS.length}`;
      $('tut-title').textContent = S.title;
      $('tut-text').innerHTML = S.text;
      $('tut-skip').textContent = last ? 'End course' : 'Skip drill';
    }
    [...$('tut-pips').children].forEach((p, i) => { p.className = i < this.step || (i === this.step && this.done) ? 'done' : i === this.step ? 'now' : ''; });
    $('tut-fill').style.width = (this.prog * 100).toFixed(1) + '%';
    el.classList.toggle('ok', this.done);
    const n = $('tut-note');
    n.textContent = this.note || (S.timed ? `${Math.round(this.prog * 100)}%` : `${this.count} / ${S.goal}`);
    n.className = this.note ? this.noteCls : '';
  }
};
