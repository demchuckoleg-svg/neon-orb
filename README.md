# Neon Orb

1v1 physics combat in neon. Fight a bot, play a friend on the same screen, watch two bots fight, or learn the basics in the tutorial. Runs in any modern browser on desktop or phone, and installs to the home screen as a fullscreen app that works offline.

## Play
- **Online:** once GitHub Pages is on (see below), the game lives at `https://<your-username>.github.io/neon-orb/`.
- **On your phone's home screen:** open that link, then
  - **iPhone / iPad (Safari):** Share → **Add to Home Screen**.
  - **Android (Chrome):** ⋮ menu → **Install app** (or **Add to Home screen**).
  It launches fullscreen with its own icon, and keeps working without a connection. New versions load the next time you open it online.
- **From a file:** `npm run build`, then open `dist/index.html`. The build is a single self-contained file, so you can also send it to someone.

## Modes
- **vs Bot:** Rookie or Veteran AI opponent. Each round a bot picks a fighting style: **Brawler** (straight at you), **Racer** (rides the outside track along the walls to skim up overspeed, then cuts in), **Grinder** (grinds rails up to rail speed, then peels off at you or Rail-Kicks a chaser) or **Runner** (escapes a lost hit through a boost pad, then whips back in). The style and current move show next to the bot's name. Veterans use these moves far more often and better than Rookies.
- **Local 2P:** Shared screen. Each player drags on their own half, or uses WASD / arrows or a gamepad.
- **Bot vs Bot:** Watch two AIs fight. Pick a matchup (Rookie ×2, Mixed, Veteran ×2) and any arena. The `1×` button cycles playback speed (1× / 2× / ½×).
- **Tutorial:** Five drills on the Classic arena: Build speed → Air-Kick Snap → Dominant hit → Rush combo → Finish it. A coach panel gives instructions, live feedback and progress, and any drill can be skipped. The rifts are sealed during the first two drills (movement only), so a new player can't lose a round before meeting the opponent.

## Arenas
| Arena | Size | Character |
|---|---|---|
| Nexus | Giant | Warp gates, gravity wells, breakable prisms, long loops |
| XL | Large | Four outer hooks and a central ring |
| Circuit | Medium | Three loops, boost lanes, bumper pockets |
| Classic | Small | Open dueling floor with angled walls |
| Sumo | Tiny | Huge rifts in every wall. Any clean hit can be a ring-out |
| Gauntlet | Long | A tube that funnels into rifts at both ends, speed lanes behind the rails |
| Vortex | Square | Gravity well in the middle, broken outer ring with clockwise pads |
| Crossfire | Medium | Warp gates link opposite corners, a cross of barriers splits the floor |

Arena layouts live in `src/js/config.js` (see `sumoMap()` and friends for the simplest examples).

## Speed
You reach cruising speed (`stats.topSpeed`) fast. Past it there is no cap: with the stick held all the way out you keep every bit of speed from boosts, rails, bumpers and launches, and flying straight keeps building it: `stats.overAccel` per second right past top speed, halving for every `stats.overHalf` of extra speed, so the push is strong at first and then ever slower, but never stops. The faster you go, the wider you turn. Set `stats.overAccel` to 0 to bring back the hard cap.

## Clashes and knockback
An even hit is a clash: both orbs take damage (the slower one more) and stop dead, keeping only `combat.clashSpeedKeep` (15%) of their speed, so whoever rushes back first wins the exchange. A clean hit launches the loser at (`combat.kbBase` + closing speed × `combat.kbMul`) × a health factor, so even a point-blank hit throws them clear, and damaged orbs fly much further, up to `combat.kbMaxSpeed` (8000). Damage scales with closing speed (`combat.loserDmg` is [slow hit, full-speed hit]), so close-range pokes chip and fast hits hurt.

## Rush combos
Right after any hit, keep steering at your rival: your orb whips back in at catch-up speed and curves after them like a comet, up to three hits in a row by default (a gold **2 HIT / 3 HIT!** counter pops up; `combat.reboundMaxChain` sets the number of follow-ups). Each rush leaves a glowing comet streak that hangs in the air, every strike bursts into a star of light, shards and sparks, and the arena dims while the flurry runs. Each chained hit does extra damage. Bots rush too, Veterans far more often. Cone, homing, catch-up speed, max follow-ups, chain bonus and window are all in `tuning.json`; set `combat.reboundTurnMin` to about 115 to bring back the old flick-only rule.

## Game-wide settings (`tuning.json`)
`tuning.json` in the repo root sets the numbers everyone plays with: speed, damage, knockback, clash balance, rounds to win, camera. It's baked into each build, so to change the game for everyone:
1. Edit a value in `tuning.json` (on GitHub: open the file → pencil icon → **Commit changes** to `main`).
2. The site redeploys in about a minute. Installed apps pick it up the next time they open online.

To experiment first, open the game with **`?tune`** at the end of the link (e.g. `…/neon-orb/?tune`). That shows a **Tune** button with live sliders. Regular players never see it. When it feels right, press **Copy as tuning.json** and paste the result over the file. Any value in `CONFIG` (`src/js/config.js`) can be added as `"section.name": value`. Unknown names or wrong types are skipped with a console warning instead of breaking the game.

Useful knobs: `combat.clashSkew` decides how much a head-on clash favors the faster orb (0 = both take the same damage, 2 = default, 4 = heavily), `combat.clashRatio` decides how uneven a hit must be before it counts as a one-sided dominant hit, and `match.winScore` sets the rounds needed to win.

## Develop
```sh
npm install
npm run dev       # local server with live reload, at http://localhost:5173
npm run build     # bundles everything into dist/index.html (+ app icons, manifest, offline worker)
npm run preview   # serve the build locally to check it
```

## Claude skills
`.claude/skills/` holds game-dev and workflow skills that Claude Code loads in every session on this repo (from the `claude-skills-list` repo's `gamedev` and `workflow` plugins). `.claude/napkin.md` is a short runbook of repo-specific lessons that Claude reads first.

## Hosting (GitHub Pages)
`.github/workflows/pages.yml` builds and deploys on every push to `main` (or run it by hand from the Actions tab). One-time setup: repo **Settings → Pages → Source: GitHub Actions**. GitHub Pages on a private repository needs a paid GitHub plan; on a free plan the repository has to be public.

## Code map
Plain JavaScript modules, no framework. `src/js/main.js` is the entry point (main loop, debug hook `window.__neon`, boot).

| Path | What's in it |
|---|---|
| `index.html`, `src/styles.css` | Page markup (menu, dialogs, tutorial panel) and styles |
| `src/js/config.js` | Every tunable number, and all arena layouts |
| `src/js/math.js` | Math helpers and the seeded RNG |
| `src/js/sim/` | The game simulation. No DOM access; deterministic. `step.js` holds `stepWorld`, the entry point |
| &nbsp;&nbsp;`world.js` | `createWorld`: builds an arena, orbs and bot brains for a mode |
| &nbsp;&nbsp;`movement.js` / `combat.js` / `surfaces.js` | Steering and snaps / orb-vs-orb hits and damage / walls, rails, pads, bumpers, ring-outs |
| &nbsp;&nbsp;`track.js` / `orbs.js` / `nav.js` / `ai.js` | Skimming, warp gates, wells and prisms / orb setup and rounds / bot pathfinding / bot decisions |
| `src/js/state.js` | The current match (`world`), the canvas and UI flags |
| `src/js/input.js` | Touch stick, mouse, keyboard and gamepad input |
| `src/js/render/` | Everything drawn. Reads the sim, never changes it. `render.js` draws one frame |
| &nbsp;&nbsp;`fx.js` / `camera.js` | Hit effects driven by sim events / camera, post-processing |
| &nbsp;&nbsp;`hud.js` / `orbs.js` / `arena.js` / `stage.js` / `tech.js` | HUD and on-screen text / orbs, trails, particles / arena pieces / background / neon overlay |
| &nbsp;&nbsp;`settings.js` / `quality.js` / `core.js` | Saved settings and performance tiers / quality presets / viewport and clock |
| `src/js/audio.js` | Synthesized sound effects |
| `src/js/ui/` | Menu, arena preview, tuning sliders, end card |
| `src/js/tutorial.js` | The five-drill tutorial |
| `public/` | App manifest, offline service worker, icons |
