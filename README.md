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
- **vs Bot:** Rookie or Veteran AI opponent.
- **Local 2P:** Shared screen. Each player drags on their own half, or uses WASD / arrows or a gamepad.
- **Bot vs Bot:** Watch two AIs fight. Pick a matchup (Rookie ×2, Mixed, Veteran ×2) and any arena. The `1×` button cycles playback speed (1× / 2× / ½×).
- **Tutorial:** Five drills on the Classic arena: Build speed → Air-Kick Snap → Dominant hit → Rebound Return → Finish it. A coach panel gives instructions, live feedback and progress, and any drill can be skipped.

## Develop
```sh
npm install
npm run dev       # local server with live reload, at http://localhost:5173
npm run build     # bundles everything into dist/index.html (+ app icons, manifest, offline worker)
npm run preview   # serve the build locally to check it
```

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
