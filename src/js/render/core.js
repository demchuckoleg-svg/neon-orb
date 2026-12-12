// =====================================================================
//  ===== VFX SEAM =====
//  Everything below READS the world. It never mutates sim state.
//  The sim talks to it only through world.events (drained once per frame)
//  and by exposing orb/obstacle fields (flash, squash, lockoutTimer, integrity, shattered...).
//  v8 VFX pass: sprite glow (no shadowBlur), pooled particles, ribbon trails, impact frames,
//  trauma shake, baked arena layer, quality tiers and photosensitivity guards.
// =====================================================================
export const V = { W: 0, H: 0, dpr: 1, dprDev: 1, zoom: 0.4, cx: 0, cy: 0, safe: { top: 0, right: 0, bottom: 0, left: 0 } };
export const RP = [{ x: 0, y: 0 }, { x: 0, y: 0 }];     // interpolated render positions per orb
export let clock = 0;                                    // render-time seconds (for pulses only)
export function tickClock(dt) { clock += dt; }
export const RT = { z: 0.4, ox: 0, oy: 0 };
