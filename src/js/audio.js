import { clamp } from './math.js';
import { solo } from './sim/world.js';
import { ui } from './state.js';
import { V } from './render/core.js';
import { Settings } from './render/settings.js';
import { toSX, toSY } from './render/hud.js';
import { dbg } from './main.js';

// ---- Procedural audio (Web Audio). Render-side only: reads world + world.events, never writes sim state.
// No files: every cue is built from oscillators and one shared noise buffer. The context is created on the
// first user gesture (autoplay policy), suspended while hidden/paused/off, and voices are capped.
export const Sfx = {
  ac: null, out: null, duck: null, bus: null, bed: null, noise: null, ok: false,
  voices: 0, maxVoices: 28, last: Object.create(null), gated: 0, bedNodes: null, wantRun: false,
  unlock() {
    if (!Settings.sound) return;
    try {
      if (!this.ac) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        const ac = this.ac = new AC({ latencyHint: 'interactive' });
        const comp = ac.createDynamicsCompressor();
        comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.18;
        this.out = ac.createGain(); this.out.gain.value = 0.8;
        this.duck = ac.createBiquadFilter(); this.duck.type = 'lowpass'; this.duck.frequency.value = 18000; this.duck.Q.value = 0.7;
        this.bus = ac.createGain(); this.bus.gain.value = 1;
        this.bed = ac.createGain(); this.bed.gain.value = 0;
        this.bus.connect(this.duck); this.bed.connect(this.duck); this.duck.connect(this.out); this.out.connect(comp); comp.connect(ac.destination);
        const len = ac.sampleRate | 0, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        this.noise = buf;
        this.buildBed();
        this.ok = true;
      }
      if (this.ac.state === 'suspended' && !document.hidden) this.ac.resume().catch(() => {});
    } catch (_) { this.ok = false; }
  },
  // Continuous kinetic bed: velocity hum (saw through a lowpass), skim harmonic, grind hiss.
  buildBed() {
    const ac = this.ac, mk = () => { const g = ac.createGain(); g.gain.value = 0; g.connect(this.bed); return g; };
    const hum = ac.createOscillator(); hum.type = 'sawtooth'; hum.frequency.value = 50;
    const humLp = ac.createBiquadFilter(); humLp.type = 'lowpass'; humLp.frequency.value = 300; humLp.Q.value = 2;
    const humG = mk(); hum.connect(humLp); humLp.connect(humG);
    const sub = ac.createOscillator(); sub.type = 'sine'; sub.frequency.value = 50; sub.connect(humG);
    const skim = ac.createOscillator(); skim.type = 'triangle'; skim.frequency.value = 300;
    const skimG = mk(); skim.connect(skimG);
    const hiss = ac.createBufferSource(); hiss.buffer = this.noise; hiss.loop = true;
    const hissBp = ac.createBiquadFilter(); hissBp.type = 'bandpass'; hissBp.frequency.value = 3800; hissBp.Q.value = 1.6;
    const hissG = mk(); hiss.connect(hissBp); hissBp.connect(hissG);
    hum.start(); sub.start(); skim.start(); hiss.start();
    this.bedNodes = { hum, sub, humLp, humG, skim, skimG, hissBp, hissG };
  },
  setEnabled(on) {
    if (!this.ac) { if (on) this.unlock(); return; }
    const t = this.ac.currentTime;
    this.out.gain.cancelScheduledValues(t); this.out.gain.setTargetAtTime(on ? 0.8 : 0, t, 0.02);
    if (!on) setTimeout(() => { if (!Settings.sound && this.ac) this.ac.suspend().catch(() => {}); }, 120);
  },
  // Stereo position + distance attenuation from the event's world position.
  place(x, y) {
    if (x === undefined || !V.W) return { pan: 0, vol: 1 };
    const sx = toSX(x), sy = toSY(y), m = Math.max(V.W, V.H) * 0.5;
    const off = Math.max(0, Math.abs(sx - V.W / 2) - V.W / 2, Math.abs(sy - V.H / 2) - V.H / 2);
    return { pan: clamp((sx / V.W) * 2 - 1, -1, 1) * 0.55, vol: clamp(1 - off / (m * 1.6), 0.25, 1) };
  },
  voice(pan, delay, dry) {
    // Returns [gainNode, startTime] wired to the bus (with optional pan), or null when over the voice cap.
    // `dry` voices skip the KO duck filter so the knockout cue itself stays crisp while the rest muffles.
    if (!this.ok || this.ac.state !== 'running' || this.voices >= this.maxVoices) return null;
    const ac = this.ac, g = ac.createGain(), dst = dry ? this.out : this.bus;
    if (pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(dst); }
    else g.connect(dst);
    return [g, ac.currentTime + (delay || 0)];
  },
  env(g, t, peak, att, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + att);
    g.gain.exponentialRampToValueAtTime(0.0001, t + att + dur);
  },
  track(node, stopAt) {
    this.voices++;
    node.onended = () => { this.voices = Math.max(0, this.voices - 1); };
    node.stop(stopAt);
  },
  tone(f0, f1, dur, type, peak, o) {
    o = o || {};
    const v = this.voice(o.pan, o.delay, o.dry); if (!v) return;
    const [g, t] = v, ac = this.ac, osc = ac.createOscillator();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur * (o.slide || 0.85));
    if (o.detune) osc.detune.value = o.detune;
    let src = osc;
    if (o.lp || o.bp) {
      const f = ac.createBiquadFilter(); f.type = o.bp ? 'bandpass' : 'lowpass'; f.frequency.value = o.bp || o.lp; f.Q.value = o.q || 1;
      osc.connect(f); src = f;
    }
    src.connect(g);
    this.env(g, t, peak, o.att || 0.004, dur);
    osc.start(t); this.track(osc, t + (o.att || 0.004) + dur + 0.05);
  },
  hit(dur, peak, o) {                                       // filtered noise burst
    o = o || {};
    const v = this.voice(o.pan, o.delay, o.dry); if (!v) return;
    const [g, t] = v, ac = this.ac, src = ac.createBufferSource();
    src.buffer = this.noise; src.playbackRate.value = o.rate || 1;
    const f = ac.createBiquadFilter(); f.type = o.type || 'bandpass'; f.Q.value = o.q || 0.9;
    f.frequency.setValueAtTime(o.f0 || 1800, t);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + dur);
    src.connect(f); f.connect(g);
    this.env(g, t, peak, o.att || 0.002, dur);
    src.start(t, Math.random() * 0.5); this.track(src, t + (o.att || 0.002) + dur + 0.05);
  },
  gate(key, minGap) {                                       // per-cue rate limit (real time)
    const now = this.ac.currentTime, l = this.last[key] || -1;
    if (now - l < minGap) return false;
    this.last[key] = now; return true;
  },
  thud(I, P, f = 130) { this.tone(f, f * 0.38, 0.16 + 0.2 * I, 'sine', 0.5 * (0.35 + 0.65 * I) * P.vol, { pan: P.pan }); },
  glass(n, peak, P, base) {
    for (let k = 0; k < n; k++)
      this.tone((base || 2200) * (1 + Math.random() * 1.4), 0, 0.08 + Math.random() * 0.18, 'triangle', peak * P.vol, { pan: P.pan, delay: Math.random() * 0.06 });
  },

  consume(events) {
    if (!this.ok || !Settings.sound || this.ac.state !== 'running') return;
    for (let i = 0; i < events.length; i++) { try { this.onEvent(events[i]); } catch (_) {} }
  },
  onEvent(e) {
    const I = e.intensity || 0, P = this.place(e.x, e.y), pan = P.pan, vol = P.vol;
    switch (e.type) {
      case 'dominantHit':
        this.thud(I, P, 120);
        this.hit(0.12 + 0.1 * I, (0.35 + 0.45 * I) * vol, { pan, f0: 3200, f1: 900, q: 0.8 });
        this.tone(660 + 440 * I, 330, 0.22, 'square', 0.07 * vol, { pan, lp: 2400 });
        if (e.chain > 0) this.tone(880 * Math.pow(2, Math.min(e.chain, 6) / 6), 0, 0.3, 'triangle', 0.18 * vol, { pan, delay: 0.04 });
        break;
      case 'clash':
        this.thud(I, P, 150);
        this.tone(640, 600, 0.28 + 0.2 * I, 'square', 0.08 * vol, { pan, lp: 3000 });
        this.tone(698, 650, 0.28 + 0.2 * I, 'square', 0.08 * vol, { pan, lp: 3000 });
        this.hit(0.16, (0.4 + 0.4 * I) * vol, { pan, f0: 4200, f1: 1200, q: 0.6 });
        break;
      case 'graze':
        if (!this.gate('graze', 0.05)) break;
        this.hit(0.05, 0.18 * vol, { pan, type: 'highpass', f0: 5000 });
        this.tone(1900, 1500, 0.05, 'triangle', 0.05 * vol, { pan });
        break;
      case 'snap':
        this.hit(0.14, 0.26 * vol, { pan, f0: 500, f1: 2600, q: 1.6, att: 0.01 });
        this.tone(260, 620, 0.1, 'sine', 0.16 * vol, { pan });
        break;
      case 'railKick':
        this.hit(0.18, 0.34 * vol, { pan, f0: 700, f1: 3600, q: 1.4, att: 0.008 });
        this.tone(196, 440, 0.24, 'sawtooth', 0.12 * vol, { pan, bp: 900, q: 3 });
        this.tone(1320, 1320, 0.32, 'triangle', 0.14 * vol, { pan, delay: 0.03 });
        this.tone(1980, 1980, 0.22, 'sine', 0.07 * vol, { pan, delay: 0.05 });
        break;
      case 'reboundSnap': {
        const step = Math.pow(2, Math.min(e.chain || 0, 8) * 2 / 12);   // +2 semitones per chain link
        this.hit(0.1, 0.2 * vol, { pan, f0: 900, f1: 3000, q: 1.4 });
        this.tone(523 * step, 523 * step, 0.08, 'triangle', 0.16 * vol, { pan });
        this.tone(784 * step, 784 * step, 0.14, 'triangle', 0.14 * vol, { pan, delay: 0.05 });
        break;
      }
      case 'shatterEnter':
        this.glass(6, 0.09, P, 2400);
        this.hit(0.3, 0.3 * vol, { pan, type: 'highpass', f0: 3000 });
        this.tone(320, 90, 0.4, 'sawtooth', 0.1 * vol, { pan, lp: 900 });
        break;
      case 'coreShatter':
        this.tone(95, 28, 0.9, 'sine', 0.75, { pan, dry: true });
        this.hit(1.1, 0.55, { pan, type: 'lowpass', f0: 2400, f1: 200, att: 0.004, dry: true });
        this.glass(10, 0.1, P, 1800);
        this.tone(1760, 220, 0.5, 'square', 0.05, { pan, lp: 2600, dry: true });
        break;
      case 'ringOut':
        this.tone(640, 55, 1.0, 'sine', 0.45, { pan, slide: 1, dry: true });
        this.tone(320, 40, 1.1, 'sawtooth', 0.12, { pan, lp: 800, slide: 1, dry: true });
        this.hit(0.9, 0.4, { pan, f0: 2000, f1: 220, q: 0.7, att: 0.03, dry: true });
        break;
      case 'bumperHit':
        this.tone(170, 520, 0.2, 'square', 0.12 * vol, { pan, lp: 1600, slide: 0.4 });
        this.tone(340, 980, 0.24, 'sine', 0.2 * vol, { pan, slide: 0.35 });
        this.hit(0.06, 0.2 * vol, { pan, f0: 2400 });
        break;
      case 'boost':
        this.tone(180, 880, 0.34, 'sawtooth', 0.12 * vol, { pan, lp: 1800, slide: 1 });
        this.hit(0.3, 0.16 * vol, { pan, f0: 600, f1: 4200, q: 1.2, att: 0.02 });
        break;
      case 'warp':
        this.tone(1400, 160, 0.38, 'sine', 0.2 * vol, { pan, slide: 1 });
        this.tone(160, 1400, 0.38, 'triangle', 0.1 * vol, { pan, slide: 1 });
        break;
      case 'break':
        this.glass(7, 0.1, P, 1600);
        this.hit(0.22, 0.3 * vol, { pan, type: 'highpass', f0: 2200 });
        this.thud(0.4, P, 180);
        break;
      case 'wallHit': case 'pillarHit': case 'monolithHit': case 'railHit': {
        if (!this.gate(e.type + e.a, 0.045)) break;
        this.thud(I, P, e.type === 'monolithHit' ? 95 : 130);
        this.hit(0.06 + 0.08 * I, (0.12 + 0.35 * I) * vol, { pan, type: 'lowpass', f0: 1400 + 2400 * I });
        const ring = e.type === 'railHit' ? 1240 : e.type === 'pillarHit' ? 560 : e.type === 'monolithHit' ? 330 : 0;
        if (ring) this.tone(ring, ring * 0.98, 0.18 + 0.2 * I, 'triangle', (0.05 + 0.1 * I) * vol, { pan });
        break;
      }
      case 'roundGo':
        this.tone(880, 880, 0.3, 'triangle', 0.16);
        this.tone(1320, 1320, 0.42, 'triangle', 0.12, { delay: 0.02 });
        this.hit(0.2, 0.12, { f0: 1200, f1: 5000, q: 1.2 });
        break;
      case 'roundStart':
        this.tone(440, 440, 0.12, 'triangle', 0.08);
        break;
    }
  },

  // Per frame: kinetic bed levels, KO ducking, suspend while gated for a while.
  update(w, dt) {
    if (!this.ac || !this.ok) return;
    const ac = this.ac, t = ac.currentTime, B = this.bedNodes;
    const active = Settings.sound && !document.hidden && !ui.menuOpen && !dbg.paused &&
      w.phase !== 'menu' && w.phase !== 'matchEnd';
    if (!active) {
      this.gated += dt;
      this.bed.gain.setTargetAtTime(0, t, 0.04);
      if (this.gated > 0.35 && ac.state === 'running') ac.suspend().catch(() => {});
      return;
    }
    this.gated = 0;
    if (ac.state === 'suspended') { ac.resume().catch(() => {}); return; }
    // The bed only runs in live play; countdown / KO / round end are quiet so the cues read clearly.
    const live = w.phase === 'play';
    const slow = w.timeScale < 1;
    this.duck.frequency.setTargetAtTime(slow ? 650 : 18000, t, slow ? 0.03 : 0.25);
    this.bus.gain.setTargetAtTime(slow ? 0.75 : 1, t, 0.08);
    this.bed.gain.setTargetAtTime(live ? 1 : 0, t, live ? 0.15 : 0.05);
    // Focus orb: player 1 in bot mode, else the faster orb; the other contributes a little hum.
    let sr = 0, skim = 0, grind = 0;
    for (const o of w.orbs) {
      if (!o.alive) continue;
      const k = (solo(w) && o.id === 1) ? 0.35 : 1, s = Math.hypot(o.vx, o.vy) / Math.max(1, o.stats.topSpeed);
      sr = Math.max(sr, s * k); skim = Math.max(skim, (o.skim || 0) * k); grind = Math.max(grind, o.grinding > 0 ? k : 0);
    }
    const f = 42 + 58 * Math.min(sr, 1.5);
    B.humG.gain.setTargetAtTime(0, t, 0.05);
    B.skim.frequency.setTargetAtTime(f * 6, t, 0.08);
    B.skimG.gain.setTargetAtTime(0.03 * skim, t, 0.06);
    B.hissBp.frequency.setTargetAtTime(2600 + 1800 * Math.min(sr, 1.3), t, 0.05);
    B.hissG.gain.setTargetAtTime(0.09 * grind, t, grind ? 0.02 : 0.06);
  }
};
['pointerdown', 'keydown', 'touchend'].forEach(t => window.addEventListener(t, () => Sfx.unlock(), { capture: true, passive: true }));
document.addEventListener('visibilitychange', () => {
  if (!Sfx.ac) return;
  if (document.hidden) Sfx.ac.suspend().catch(() => {});
});
