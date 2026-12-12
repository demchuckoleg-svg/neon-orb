import { CONFIG, DEFAULTS } from '../config.js';
import { DEG } from '../math.js';
import { world } from '../state.js';
import { $ } from './menu.js';

// Tuning sliders: `stat` writes to every orb's stats; `p` is a CONFIG path.
const TUNING = [
  { g: 'Movement' },
  { stat: 'topSpeed', label: 'Top Speed', min: 900, max: 2600, step: 25 },
  { stat: 'accel', label: 'Acceleration', min: 400, max: 3500, step: 25 },
  { stat: 'handling', label: 'Handling (turn rate)', min: 6, max: 30, step: 0.5, fmt: v => v.toFixed(1) },
  { g: 'Snap' },
  { stat: 'snapKeep', label: 'Snap Speed Keep', min: 0.5, max: 1, step: 0.01, fmt: v => Math.round(v * 100) + '%' },
  { stat: 'snapCooldown', label: 'Snap Cooldown', min: 0.1, max: 1, step: 0.02, fmt: v => v.toFixed(2) + 's' },
  { p: 'input.kbTurnRate', label: 'Keyboard Turn Rate', min: 4, max: 40, step: 1, fmt: v => Math.round(v / DEG) + '°/s' },
  { g: 'Bounce / Lockout / DI' },
  { p: 'statics.wall', label: 'Wall Bounce Keep', min: 0.5, max: 1, step: 0.01, fmt: v => Math.round(v * 100) + '%' },
  { p: 'combat.lockout', label: 'Rebound Lockout', min: 0, max: 0.35, step: 0.01, fmt: v => Math.round(v * 1000) + 'ms' },
  { p: 'combat.diMaxDeg', label: 'DI Max Angle', min: 0, max: 30, step: 1, fmt: v => v + '°' },
  { p: 'combat.diRate', label: 'DI Responsiveness', min: 1, max: 20, step: 0.5, fmt: v => v.toFixed(1) },
  { g: 'Damage / Knockback' },
  { p: 'combat.damageMul', label: 'Damage ×', min: 0.25, max: 3, step: 0.05, fmt: v => v.toFixed(2) + '×' },
  { p: 'combat.clashRatio', label: 'Clash Ratio (equal window)', min: 1, max: 3, step: 0.05, fmt: v => v.toFixed(2) },
  { p: 'combat.kbMul', label: 'Knockback ×', min: 0.25, max: 2.5, step: 0.05, fmt: v => v.toFixed(2) + '×' },
  { p: 'combat.domBrake', label: 'Dominant Brake', min: 0, max: 1, step: 0.05, fmt: v => Math.round(v * 100) + '%' },
  { p: 'combat.grazeSpeed', label: 'Graze Speed Limit', min: 100, max: 1500, step: 25 },
  { g: 'Camera' },
  { p: 'cam.spanRest', label: 'View Span (rest)', min: 800, max: 2400, step: 50 },
  { p: 'cam.spanTop', label: 'View Span (top speed)', min: 1000, max: 3200, step: 50 }
];
function getPath(obj, path) { return path.split('.').reduce((o, k) => o[k], obj); }
function setPath(obj, path, v) { const ks = path.split('.'); const last = ks.pop(); ks.reduce((o, k) => o[k], obj)[last] = v; }
export function buildTuning() {
  const panel = $('tuning-panel');
  panel.innerHTML = '';
  for (const t of TUNING) {
    if (t.g) { const d = document.createElement('div'); d.className = 't-group'; d.textContent = t.g; panel.appendChild(d); continue; }
    const fmt = t.fmt || (v => String(v));
    const cur = t.stat ? CONFIG.stats[t.stat] : getPath(CONFIG, t.p);
    const g = document.createElement('div'); g.className = 'slider-group';
    g.innerHTML = `<div class="slider-label"><span>${t.label}</span><span class="v">${fmt(cur)}</span></div><input type="range" min="${t.min}" max="${t.max}" step="${t.step}" value="${cur}">`;
    const inp = g.querySelector('input'), lab = g.querySelector('.v');
    t.inp = inp; t.lab = lab;
    inp.oninput = () => {
      const v = +inp.value; lab.textContent = fmt(v);
      if (t.stat) { CONFIG.stats[t.stat] = v; world.orbs.forEach(o => { o.stats[t.stat] = v; }); } else setPath(CONFIG, t.p, v);
    };
    panel.appendChild(g);
  }
  const rb = document.createElement('button'); rb.id = 't-reset'; rb.textContent = 'Reset to defaults';
  rb.onclick = () => {
    for (const t of TUNING) {
      if (t.g) continue;
      const v = t.stat ? DEFAULTS.stats[t.stat] : getPath(DEFAULTS, t.p);
      t.inp.value = v; t.inp.oninput();
    }
  };
  panel.appendChild(rb);
}
