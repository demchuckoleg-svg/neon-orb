import { createWorld } from './sim/world.js';

// =====================================================================
//  INPUT — floating stick (touch / mouse), keyboard virtual stick, gamepads
// =====================================================================
export const canvas = document.getElementById('game');
export const ctx = canvas.getContext('2d');
export const ui = { menuOpen: true, paused: false, speed: 1 };   // speed: Bot vs Bot playback rate
export let world = createWorld('bot', 'easy', 'nexus');
export function setWorld(w) { world = w; }
