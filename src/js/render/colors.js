import { CONFIG } from '../config.js';
import { TAU } from '../math.js';
import { ctx, world } from '../state.js';
import { RT, V } from './core.js';
import { QL } from './quality.js';

// ---- Color helpers -------------------------------------------------------------------------
const _rgb = {};
export function hexRgb(c) {
  let v = _rgb[c];
  if (v) return v;
  let h = String(c).replace('#', '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const n = parseInt(h, 16);
  v = isNaN(n) ? [255, 255, 255] : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  _rgb[c] = v;
  return v;
}
const _rgba0 = {};
function rgba0(c) { return _rgba0[c] || (_rgba0[c] = (([r, g, b]) => `rgba(${r},${g},${b},0)`)(hexRgb(c))); }
export function isSaturatedRed(c) {
  const [r, g, b] = hexRgb(c), mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  if (mx < 60 || mx === mn) return false;
  const sat = (mx - mn) / mx;
  let hue;
  if (mx === r) hue = ((g - b) / (mx - mn) + 6) % 6 * 60; else if (mx === g) hue = ((b - r) / (mx - mn) + 2) * 60; else hue = ((r - g) / (mx - mn) + 4) * 60;
  return sat > 0.45 && (hue < 30 || hue > 330);
}
export function orbColor(id) { const K = CONFIG.colors; return (world.mode !== '2p' && id === 1) ? K.bot : K.orb[id]; }
function orbFill(id) { const K = CONFIG.colors; return (world.mode !== '2p' && id === 1) ? K.botFill : K.orbFill[id]; }

// ---- Sprite cache: pre-rendered glows (canvas elements, not OffscreenCanvas: older iOS lacks it)
export function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0); return c; }
export const Sprites = {
  m: Object.create(null), count: 0,
  get(kind, color, px) {
    let s = 16, b = 0;
    const max = QL.spriteMax;
    while (s < px && s < max) { s <<= 1; b++; }
    let c = this.m[color];
    if (!c) { c = this.m[color] = Object.create(null); }
    let arr = c[kind];
    if (!arr) arr = c[kind] = [];
    return arr[b] || (arr[b] = this.make(kind, color, s));
  },
  make(kind, color, s) {
    if (++this.count > 400) { this.m = Object.create(null); this.count = 1; }   // runaway guard
    const [r, g, b] = hexRgb(color);
    if (kind === 'stripV') {                                  // vertical fade: transparent top -> color bottom
      const c = makeCanvas(4, s), x = c.getContext('2d');
      const gr = x.createLinearGradient(0, 0, 0, s);
      gr.addColorStop(0, `rgba(${r},${g},${b},0)`); gr.addColorStop(0.6, `rgba(${r},${g},${b},0.35)`); gr.addColorStop(1, `rgba(${r},${g},${b},1)`);
      x.fillStyle = gr; x.fillRect(0, 0, 4, s);
      return c;
    }
    const c = makeCanvas(s, s), x = c.getContext('2d'), h = s / 2;
    const gr = x.createRadialGradient(h, h, 0, h, h, h);
    if (kind === 'glow') {                                    // soft neon halo (exp-like falloff)
      gr.addColorStop(0, `rgba(${r},${g},${b},0.95)`); gr.addColorStop(0.1, `rgba(${r},${g},${b},0.7)`);
      gr.addColorStop(0.28, `rgba(${r},${g},${b},0.3)`); gr.addColorStop(0.52, `rgba(${r},${g},${b},0.1)`);
      gr.addColorStop(0.78, `rgba(${r},${g},${b},0.03)`); gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
    } else if (kind === 'core') {                             // white-hot center bleeding into the color
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.22, 'rgba(255,255,255,0.95)');
      gr.addColorStop(0.5, `rgba(${r},${g},${b},0.55)`); gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
    } else {                                                  // 'body': opaque shaded sphere, rim in color
      const f = hexRgb(orbFillFor(color));
      gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.3, `rgb(${f[0]},${f[1]},${f[2]})`);
      gr.addColorStop(0.66, `rgb(${r},${g},${b})`); gr.addColorStop(0.9, `rgb(${r * 0.55 | 0},${g * 0.55 | 0},${b * 0.55 | 0})`);
      gr.addColorStop(1, `rgb(${r},${g},${b})`);
    }
    x.fillStyle = gr;
    if (kind === 'body') { x.beginPath(); x.arc(h, h, h - 0.5, 0, TAU); x.fill(); } else x.fillRect(0, 0, s, s);
    return c;
  },
  clear() { this.m = Object.create(null); this.count = 0; }
};
function orbFillFor(color) {
  const K = CONFIG.colors;
  if (color === K.bot) return K.botFill;
  const i = K.orb.indexOf(color);
  return i >= 0 ? K.orbFill[i] : '#ffffff';
}
// Draw a cached radial sprite centered at (x,y) with radius r in the CURRENT transform's units.
// `scale` = device pixels per unit (world: zoom*dpr, screen: dpr) so the right size bucket is used.
export function glowAt(kind, color, x, y, r, alpha, scale) {
  if (!(alpha > 0.004) || !(r > 0)) return;
  const img = Sprites.get(kind, color, r * 2 * (scale || RT.z * V.dpr));
  ctx.globalAlpha = alpha > 1 ? 1 : alpha;
  ctx.drawImage(img, x - r, y - r, r * 2, r * 2);
}
