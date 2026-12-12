import { ui, world } from '../state.js';
import { playerName } from '../render/hud.js';
import { $ } from './menu.js';
import { Tut } from '../tutorial.js';

export let lastPhase = '';
export function resetPhaseSync() { lastPhase = ''; }   // forces syncDom to refresh the end card and buttons
export function syncDom() {
  if (world.phase === lastPhase) return;
  lastPhase = world.phase;
  const end = world.phase === 'matchEnd';
  $('endcard').classList.toggle('hidden', !end || ui.menuOpen);
  $('topbtns').classList.toggle('hidden',end||ui.menuOpen);
  if(end)$('tuning-panel').classList.remove('open');
  if (end) {
    const tut = world.mode === 'tutorial';
    $('end-msg').textContent = tut ? (Tut.skipped ? 'TRAINING OVER' : 'COURSE COMPLETE')
      : `${playerName(world, world.matchWinner)} WINS ${world.scores[0]}–${world.scores[1]}`;
    $('btn-rematch').textContent = tut ? 'Fight a bot' : 'Rematch';
  }
}
