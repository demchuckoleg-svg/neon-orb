# Napkin Runbook

## Curation Rules
- Re-prioritize on every read.
- Keep recurring, high-value notes only.
- Max 10 items per category.
- Each item includes date + "Do instead".

## Execution & Validation (Highest Priority)
1. **[2026-12-18] Verify gameplay changes in a real browser, not by reading code**
   Do instead: `npm run build`, then `npx vite preview --host 127.0.0.1 --port 4173`, and drive it with Playwright through `window.__neon` (startMatch, startTutorial, headOn, hold, stepN, vfx.perf). Take a screenshot and look at it.
2. **[2026-12-18] Deterministic checks: step the sim yourself**
   Do instead: `__neon.pause(true)`, then `__neon.hold(id, x, y, mag)` + `__neon.stepN(n)` (120 steps = 1 s). Read `__neon.log` for sim events. Real-time waits vary with machine load.
3. **[2026-12-18] Check the HUD on narrow portrait phones**
   Do instead: screenshot Pixel 7 and iPhone SE portrait. Centre HUD text and long labels collide first there.

## Shell & Command Reliability
1. **[2026-12-18] Node ESM scripts can't `import 'playwright'` from a scratch folder**
   Do instead: `createRequire(import.meta.url)('/opt/node-tools/node_modules/playwright/index.js')` (path from `node -e "console.log(require.resolve('playwright'))"`).

## Domain Behavior Guardrails
1. **[2026-12-18] The sim (`src/js/sim/`) must stay deterministic and DOM-free**
   Do instead: put mode-specific rules (tutorial, UI) outside `sim/`, e.g. the tutorial adds or removes its own statics (`seal: true`) rather than branching inside `surfaces.js`.
2. **[2026-12-18] Arenas are small relative to top speed**
   Do instead: any drill or goal that needs sustained speed must expect steering. A straight line hits a wall (Classic: ~2.3 s at speed) before most timers fill.
3. **[2026-12-18] Game-wide numbers live in `tuning.json`, layouts in `src/js/config.js`**
   Do instead: change balance in `tuning.json` (and test with `?tune`), not by editing `CONFIG` defaults.

## User Directives
1. **[2026-12-18] Develop on the session branch, not `main`**
   Do instead: commit to the assigned `claude/...` branch; merging to `main` deploys to GitHub Pages, so ask first.
