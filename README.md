# Neon Orb PvP — Nexus v16

Single-file HTML5 Canvas 1v1 PvP physics combat game. Open `Neon-Orb-v16-Nexus.html` in any modern browser to play.

## Highlights (v16)
- **Movement & Close-Combat Physics:** Speed-dependent turn commitment (`handlingSpeedCurve`), tight-spin speed bleed (`spinBleed`), clean hit separation floor (`sepSpeed` / `minPopSpeed`), 95 ms input buffer for Air-Kick Snap & Rebound Return, and coalesced touch/mouse flick detection.
- **Rails & Counter-Play:** Rail-Kick 180° reversals (112% speed boost off rails), Rail Charge acceleration while grinding, slingshot inward peel-off, and bot rail-exit intercept.
- **Procedural Web Audio & VFX:** Zero-dependency Web Audio synth driven off `world.events` (with stereo panning, slow-mo low-pass filter, continuous speed/skim/grind beds, and Settings toggle), clash dominance tether (`drawTether`), speed lines, parallax dust, post-processing (`PostFx`), and word-free pulse/ring indicators for Rebound, Snap cooldown, Rail-Kick, Chains, and Shattered state.
