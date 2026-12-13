import { CONFIG, DEFAULTS } from '../config.js';
import { DEG } from '../math.js';
import { world } from '../state.js';
import { $ } from './menu.js';

// Owner-only tuning panel. Players get the values in tuning.json (baked into the build); open the
// game with ?tune in the link to show the Tune button, try values live, and copy them back out.
// `p` is a CONFIG path; "stats.*" values are also written to both orbs in the current match.
const TUNING = [
  { g: 'Movement' },
  { p: 'stats.topSpeed', label: 'Top Speed (fast accel up to)', min: 900, max: 5000, step: 25 },
  { p: 'stats.accel', label: 'Acceleration', min: 400, max: 6000, step: 25 },
  { p: 'stats.overAccel', label: 'Overdrive Accel (past top, 0 = capped)', min: 0, max: 3000, step: 25 },
  { p: 'stats.overHalf', label: 'Overdrive Halves Every (+speed, 0 = never)', min: 0, max: 3000, step: 50 },
  { p: 'stats.handling', label: 'Handling (turn rate)', min: 6, max: 60, step: 0.5, fmt: v => v.toFixed(1) },
  { g: 'Snap' },
  { p: 'stats.snapKeep', label: 'Snap Speed Keep', min: 0.5, max: 1, step: 0.01, fmt: v => Math.round(v * 100) + '%' },
  { p: 'stats.snapCooldown', label: 'Snap Cooldown', min: 0.1, max: 1, step: 0.02, fmt: v => v.toFixed(2) + 's' },
  { p: 'input.kbTurnRate', label: 'Keyboard Turn Rate', min: 4, max: 40, step: 1, fmt: v => Math.round(v / DEG) + '°/s' },
  { g: 'Bounce / Lockout / DI' },
  { p: 'statics.wall', label: 'Wall Bounce Keep', min: 0.5, max: 1, step: 0.01, fmt: v => Math.round(v * 100) + '%' },
  { p: 'combat.lockout', label: 'Rebound Lockout', min: 0, max: 0.35, step: 0.01, fmt: v => Math.round(v * 1000) + 'ms' },
  { p: 'combat.diMaxDeg', label: 'DI Max Angle', min: 0, max: 30, step: 1, fmt: v => v + '°' },
  { p: 'combat.diRate', label: 'DI Responsiveness', min: 1, max: 20, step: 0.5, fmt: v => v.toFixed(1) },
  { g: 'Damage / Knockback' },
  { p: 'combat.damageMul', label: 'Damage ×', min: 0.25, max: 3, step: 0.05, fmt: v => v.toFixed(2) + '×' },
  { p: 'combat.clashRatio', label: 'Clash Ratio (equal window)', min: 1, max: 3, step: 0.05, fmt: v => v.toFixed(2) },
  { p: 'combat.clashSkew', label: 'Clash Speed Bias (0 = even)', min: 0, max: 4, step: 0.25, fmt: v => v.toFixed(2) },
  { p: 'combat.clashSpeedKeep', label: 'Speed Kept After Clash (0 = full bounce)', min: 0, max: 1, step: 0.05, fmt: v => v ? Math.round(v * 100) + '%' : 'off' },
  { p: 'combat.kbBase', label: 'Knockback Base (every hit)', min: 0, max: 10000, step: 100 },
  { p: 'combat.kbMul', label: 'Knockback from Speed ×', min: 0.25, max: 6, step: 0.05, fmt: v => v.toFixed(2) + '×' },
  { p: 'combat.kbMin', label: 'Knockback at Full Health', min: 0, max: 1.5, step: 0.05, fmt: v => v.toFixed(2) },
  { p: 'combat.kbMax', label: 'Knockback at Low Health', min: 0, max: 2, step: 0.05, fmt: v => v.toFixed(2) },
  { p: 'combat.kbMaxSpeed', label: 'Max Launch Speed', min: 2000, max: 10000, step: 250 },
  { p: 'combat.domBrake', label: 'Dominant Brake', min: 0, max: 1, step: 0.05, fmt: v => Math.round(v * 100) + '%' },
  { p: 'combat.grazeSpeed', label: 'Graze Speed Limit', min: 100, max: 1500, step: 25 },
  { g: 'Rush combos' },
  { p: 'combat.reboundCone', label: 'Rush Aim Cone', min: 20, max: 120, step: 5, fmt: v => v + '°' },
  { p: 'combat.reboundHoming', label: 'Rush Homing', min: 0, max: 12, step: 0.5, fmt: v => v.toFixed(1) },
  { p: 'combat.reboundCatchUp', label: 'Rush Catch-up Speed', min: 0, max: 1200, step: 50 },
  { p: 'combat.reboundMaxChain', label: 'Max Follow-ups', min: 0, max: 6, step: 1 },
  { p: 'combat.reboundChainBonus', label: 'Chain Damage Bonus', min: 0, max: 0.5, step: 0.05, fmt: v => '+' + Math.round(v * 100) + '%/hit' },
  { p: 'combat.reboundWindow', label: 'Rush Window', min: 0.2, max: 1.2, step: 0.05, fmt: v => v.toFixed(2) + 's' },
  { g: 'Match' },
  { p: 'match.winScore', label: 'First to (rounds)', min: 1, max: 9, step: 1 },
  { g: 'Camera' },
  { p: 'cam.spanRest', label: 'View Span (rest)', min: 800, max: 4000, step: 50 },
  { p: 'cam.spanTop', label: 'View Span (top speed)', min: 1000, max: 6000, step: 50 }
];
function getPath(obj, path) { return path.split('.').reduce((o, k) => o[k], obj); }
function setPath(obj, path, v) { const ks = path.split('.'); const last = ks.pop(); ks.reduce((o, k) => o[k], obj)[last] = v; }
// Tune button: shown with ?tune in the link, or switched on in Settings (remembered on this device,
// so it works in the home-screen app too, which has no address bar).
const urlTune = /[?&#]tune\b/.test(location.search + location.hash);
let storedTune = false;
try { storedTune = window.localStorage.getItem('neonOrb.tune') === '1'; } catch (_) {}
export function tuneOn() { return urlTune || storedTune; }
function syncTuneUi() {
  $('btn-tuning').hidden = !tuneOn();
  if (!tuneOn()) $('tuning-panel').classList.remove('open');
  const b = $('btn-tune-toggle');
  b.textContent = `Tune sliders: ${tuneOn() ? 'On' : 'Off'}`;
  b.classList.toggle('active', tuneOn());
}
function setTuneOn(v) {
  storedTune = v;
  try { window.localStorage.setItem('neonOrb.tune', v ? '1' : '0'); } catch (_) {}
  syncTuneUi();
}

export function buildTuning() {
  $('btn-tune-toggle').onclick = () => setTuneOn(!storedTune);
  syncTuneUi();
  const panel = $('tuning-panel');
  panel.innerHTML = '';
  for (const t of TUNING) {
    if (t.g) { const d = document.createElement('div'); d.className = 't-group'; d.textContent = t.g; panel.appendChild(d); continue; }
    const fmt = t.fmt || (v => String(v));
    const cur = getPath(CONFIG, t.p);
    const g = document.createElement('div'); g.className = 'slider-group';
    g.innerHTML = `<div class="slider-label"><span>${t.label}</span><span class="v">${fmt(cur)}</span></div><input type="range" min="${t.min}" max="${t.max}" step="${t.step}" value="${cur}">`;
    const inp = g.querySelector('input'), lab = g.querySelector('.v');
    t.inp = inp; t.lab = lab;
    inp.oninput = () => {
      const v = +inp.value; lab.textContent = fmt(v);
      setPath(CONFIG, t.p, v);
      if (t.p.startsWith('stats.')) world.orbs.forEach(o => { o.stats[t.p.slice(6)] = v; });
    };
    panel.appendChild(g);
  }
  const rb = document.createElement('button'); rb.id = 't-reset'; rb.textContent = 'Reset to tuning.json';
  rb.onclick = () => {
    for (const t of TUNING) {
      if (t.g) continue;
      t.inp.value = getPath(DEFAULTS, t.p); t.inp.oninput();
    }
  };
  // Copy every slider as tuning.json, ready to paste into the repo.
  const cb = document.createElement('button'); cb.id = 't-copy'; cb.textContent = 'Copy as tuning.json';
  const out = document.createElement('textarea'); out.id = 't-out'; out.readOnly = true; out.hidden = true;
  cb.onclick = async () => {
    const json = { _readme: 'Game-wide settings. Paste over tuning.json in the repo and commit to main.' };
    for (const t of TUNING) if (!t.g) json[t.p] = getPath(CONFIG, t.p);
    const text = JSON.stringify(json, null, 2) + '\n';
    out.value = text; out.hidden = false; out.select();
    try { await navigator.clipboard.writeText(text); cb.textContent = 'Copied ✓'; }
    catch (_) { cb.textContent = 'Select the text below and copy it'; }
    setTimeout(() => { cb.textContent = 'Copy as tuning.json'; }, 2500);
  };
  panel.append(rb, cb, out);
}
