import TUNING_FILE from '../../tuning.json';

// =====================================================================
//  CONFIG — every tunable number lives here
// =====================================================================
export const CONFIG = {
  sim: { hz: 120, maxSubsteps: 8, seed: 20251211 },

  // Maps. Layout coordinates are offsets from the arena center, in "reference" space that is scaled
  // to w×h (refW/refH). Angles in degrees unless noted. Screen y points down, so increasing angle = clockwise.
  maps: {
    xl: {
      name: 'XL', w: 7600, h: 5000, refW: 7600, refH: 5000,
      riftDepth: 170, spawn: [[-1150, 700], [1150, -700]],
      rifts: [
        { side: 'top', at: 0.5, width: 520 }, { side: 'bottom', at: 0.5, width: 520 },
        { side: 'left', at: 0.5, width: 440 }, { side: 'right', at: 0.5, width: 440 }
      ],
      pillars: [[0, 0, 180],
                [-2100, -1150, 130], [2100, -1150, 130], [-2100, 1150, 130], [2100, 1150, 130],   // hook cores
                [0, -1450, 110], [0, 1450, 110], [0, -2050, 85], [0, 2050, 85],                   // spine + rift guards
                [-2650, 0, 100], [2650, 0, 100], [-3330, 0, 70], [3330, 0, 70]],                 // side posts + rift guards
      monoliths: [
        [-3450, -2150, 420, 46,  Math.PI / 4], [3450, -2150, 420, 46, -Math.PI / 4],
        [-3450,  2150, 420, 46, -Math.PI / 4], [3450,  2150, 420, 46,  Math.PI / 4],
        [-1000, -2150, 300, 40, 0], [1000, -2150, 300, 40, 0], [-1000, 2150, 300, 40, 0], [1000, 2150, 300, 40, 0]
      ],
      railArcs: [
        [0, 0, 700, 28, 152], [0, 0, 700, 208, 332],                                  // orbital ring
        [-2100, -1150, 460, 66.3, 350.3], [2100, -1150, 460, 189.7, 473.7],          // 4 hooks, mouths facing the core
        [-2100,  1150, 460, 9.7, 293.7],   [2100,  1150, 460, 246.3, 530.3]
      ],
      railLines: [
        [-2700, -1900, -700, -1900], [700, -1900, 2700, -1900],    // north lanes
        [-2700,  1900, -700,  1900], [700,  1900, 2700,  1900],    // south lanes
        [-3150, -1750, -3150, -650], [-3150, 650, -3150, 1750],    // west lanes
        [ 3150, -1750,  3150, -650], [ 3150, 650,  3150, 1750]     // east lanes
      ],
      boosts: [
        [0, 440, 320, 160, 180], [0, -440, 320, 160, 0],                                    // ring, clockwise
        [-2354, -1289, 260, 140, 298.7], [2354, -1289, 260, 140, 61.3],                     // hook backs, clockwise
        [-2354, 1289, 260, 140, 241.3], [2354, 1289, 260, 140, 118.7],
        [-1700, -2200, 480, 180, 180], [1700, -2200, 480, 180, 0],                          // N/S lanes fire away from rifts
        [-1700,  2200, 480, 180, 180], [1700,  2200, 480, 180, 0],
        [-3480, -1200, 420, 170, 270], [-3480, 1200, 420, 170, 90],                         // W/E lanes fire away from rifts
        [ 3480, -1200, 420, 170, 270], [ 3480, 1200, 420, 170, 90]
      ],
      bumpers: [[-1300, -170, 62], [-1300, 170, 62], [-1490, 0, 62],     // pinball triads at the ring mouths
                [1300, -170, 62], [1300, 170, 62], [1490, 0, 62],
                [-1300, -1500, 70], [1300, -1500, 70], [-1300, 1500, 70], [1300, 1500, 70]],
      routes: [[0, 0, 440], [-2100, -1150, 290], [2100, -1150, 290], [-2100, 1150, 290], [2100, 1150, 290]]
    },
    circuit: {
      name: 'Circuit', w: 5400, h: 3600, refW: 5400, refH: 3600,
      riftDepth: 150, spawn: [[-980, 0], [980, 0]],
      rifts: [
        { side: 'top', at: 0.5, width: 460 }, { side: 'bottom', at: 0.5, width: 460 },
        { side: 'left', at: 0.5, width: 380 }, { side: 'right', at: 0.5, width: 380 }
      ],
      // [dx, dy, r]
      pillars: [[0, 0, 170], [-1650, 0, 120], [1650, 0, 120],
                [-2200, -760, 90], [2200, -760, 90], [-2200, 760, 90], [2200, 760, 90],
                [0, -1240, 80], [0, 1240, 80]],
      // [dx, dy, w, h, angleRad]
      monoliths: [
        [-2330, -1430, 380, 44,  Math.PI / 4], [2330, -1430, 380, 44, -Math.PI / 4],
        [-2330,  1430, 380, 44, -Math.PI / 4], [2330,  1430, 380, 44,  Math.PI / 4]
      ],
      // Rails: grindable loop walls. Arc: [dx, dy, R, fromDeg, toDeg] (clockwise sweep). Line: [ax, ay, bx, by]
      railArcs: [
        [0, 0, 640, 28, 152], [0, 0, 640, 208, 332],          // Orbital ring around the core, open left + right
        [-1650, 0, 430, 38, 322],                              // west hook, mouth facing the core
        [1650, 0, 430, 218, 502]                               // east hook, mouth facing the core
      ],
      railLines: [
        [-2050, -1240, -700, -1240], [700, -1240, 2050, -1240],   // north speed lanes
        [-2050,  1240, -700,  1240], [700,  1240, 2050,  1240]    // south speed lanes
      ],
      // Boost pads: [dx, dy, length, width, dirDeg]
      boosts: [
        [0, 405, 300, 150, 180], [0, -405, 300, 150, 0],         // orbital ring, clockwise
        [-1925, 0, 260, 140, 270], [1925, 0, 260, 140, 90],      // backs of the hooks, clockwise
        [-1450, -1520, 420, 170, 180], [1450, -1520, 420, 170, 0],  // north lanes fire away from the rift
        [-1450,  1520, 420, 170, 180], [1450,  1520, 420, 170, 0]   // south lanes
      ],
      // Bumpers: [dx, dy, r] — kick you away faster than you came in
      bumpers: [[-900, -880, 70], [900, -880, 70], [-900, 880, 70], [900, 880, 70]],
      // Bot speed-building loops: [dx, dy, R] circles followed clockwise
      routes: [[0, 0, 405], [-1650, 0, 275], [1650, 0, 275]]
    },
    classic: {
      name: 'Classic', w: 3200, h: 2200, refW: 4400, refH: 3000,
      riftDepth: 150, spawn: [[-700, 0], [700, 0]], spawnAbs: true,
      rifts: [
        { side: 'top', at: 0.5, width: 460 }, { side: 'bottom', at: 0.5, width: 460 },
        { side: 'left', at: 0.5, width: 380 }, { side: 'right', at: 0.5, width: 380 }
      ],
      pillars: [[-780, -540, 85], [780, -540, 85], [-780, 540, 85], [780, 540, 85]],
      monoliths: [
        [-1480, -920, 340, 44,  Math.PI / 4], [1480, -920, 340, 44, -Math.PI / 4],
        [-1480,  920, 340, 44, -Math.PI / 4], [1480,  920, 340, 44,  Math.PI / 4]
      ],
      railArcs: [], railLines: [], boosts: [], bumpers: [],
      routes: 'ellipse'
    }
  },

  // Track pieces
  track: {
    railKeep: 0.97,          // speed kept on a hard rail hit
    grindSpeed: 560,         // impact speed into a rail below which you always grind along it (no speed loss)
    grindSin: 0.47,          // ...or any contact shallower than ~28° grinds, however fast
    grindRestitution: 0.1,
    railAccel: 750,          // u/s² acceleration gained while grinding a rail
    railCap: 1.22,           // × top speed cap while grinding
    railGrace: 0.50,         // s of reduced overspeed brake after peeling off a rail
    railKickKeep: 1.12,      // × speed kept on a Rail-Kick 180° reversal (counter-attack vs chasers)
    railKickCap: 1.35,       // × top speed a Rail-Kick can push you to (never below your current speed)
    railKickReach: 75,       // distance from a rail surface that qualifies for a Rail-Kick
    railKickHitStop: 0.024,
    bumperHitStop: 0.018,
    prismHitStop: 0.018,
    boostAccel: 3400,        // u/s² along the pad direction while on a pad
    boostCap: 1.4,           // × top speed
    bumperKick: 1.12, bumperMin: 1250, bumperCap: 1.5   // exit speed = max(in × kick, min), capped at cap × top speed
  },

  // Per-orb stats (copied into every orb so classes can override later)
  stats: { r: 28, mass: 1, topSpeed: 1800, accel: 950, handling: 19.5, snapKeep: 0.80, snapCooldown: 0.40,
    overAccel: 0,     // u/s² gained past topSpeed while holding the stick fully forward (0 = topSpeed is a hard cap)
    overHalf: 0 },    // ...and that gain halves for every overHalf of speed past topSpeed (0 = no falloff)

  move: {
    snapMinAngle: 2.35,       // rad (~135 deg) between velocity and stick to trigger Air-Kick
    snapMinSpeed: 420, snapMinKeepSpeed: 380, snapHitStop: 0.014,
    snapBuffer: 0.095,        // s input buffer so early reverse flicks fire on the first legal frame
    handlingSpeedCurve: 1.8,  // scales turn rate down with speed^2 so high-speed jousts commit cleanly
    glideDrag: 1.8, lockoutDrag: 0.25, carveLoss: 0.06, spinBleed: 0.45, overspeedBrake: 0.45,
    standStartSpeed: 45, inputDeadzone: 0.05,
    overdriveMag: 0.85, overdriveCone: 0.35,   // overdrive: stick this far out, within this many rad of your heading
  },

  statics: { wall: 0.92, pillar: 0.94, monolith: 0.96, fxMinSpeed: 240 },
  nav: { cell: 80, clearance: 34, repath: 0.35 },

  combat: {
    lockout: 0.18,              // base rebound lockout (s)
    lockoutLowBonus: 1.0,       // extra lockout fraction at 0 resistance
    domLockoutFrac: 0.25,       // dominant orb's lockout as fraction of base
    shatterLockoutMin: 0.40,    // loser that is shattered gets at least this (slam window)
    diMaxDeg: 14, diRate: 7,    // Directional Influence: max nudge angle, rad/s of correction
    pairCooldown: 0.10,         // min time between damaging orb-orb hits
    grazeSpeed: 650,            // closing speed below which contact is a graze
    grazeRestitution: 0.35, grazeDamage: 1.0, grazeLockout: 0.04,
    dmgRefClosing: 3600,        // closing speed that yields max damage
    clashRatio: 1.35,           // momentum ratio below which a hit is a mutual clash
    clashSkew: 2,               // clash damage bias toward the slower orb: 0 = equal, 2 = scales with the square of momentum share
    domChip: [2, 4], loserDmg: [12, 22], clashDmg: [7, 13],
    damageMul: 1,
    kbMin: 0.12, kbMax: 1.05, kbMul: 1, kbMaxSpeed: 4200,
    kbBase: 0,                  // flat launch added to every clean hit before the health factor (separates point-blank hits)
    resHigh: 0.85, resMid: 0.10,      // knockback resistance at >=70% and at 30% integrity
    integrityHigh: 70, integrityLow: 30,
    domBrake: 0.55, sepSpeed: 540, minPopSpeed: 760, tangentKeep: 0.92,
    clashShare: 0.5, clashBase: 0.35,
    clashSpeedKeep: 0,          // >0: after a clash each orb keeps only this share of the speed it came in with
    hitStopClash: 0.085, hitStopDom: 0.05, hitStopKO: 0.20,
    // Rebound Return: after any orb-orb hit, a flick back toward the opponent within the window
    // cancels lockout (from reboundCancelAt of it), ignores snap cooldown, keeps the bounce speed and
    // gets a little aim help. Hits landed off a Rebound Return chain for bonus damage.
    reboundWindow: 0.5, reboundCancelAt: 0.42, reboundKeep: 1.08, reboundMinSpeed: 1350,
    reboundAimDeg: 22, reboundChainBonus: 0.15, reboundChainMax: 4, reboundHitStop: 0.03,
    // Rush (the comet follow-up): steering within reboundCone° of the rival during the window fires it.
    // reboundTurnMin > 0 brings back the old rule that you must also reverse that many degrees.
    reboundCone: 60, reboundTurnMin: 0,
    reboundCatchUp: 600,        // the whip-back is at least this much faster than the rival is flying away
    reboundMaxMul: 1.5,         // ...capped at this × top speed
    reboundHoming: 5,           // rad/s of extra turn toward the rival while a rush is live (the comet curve)
    reboundGrazeMul: 0.2,       // a rushing orb's contact counts as a real hit down to this × grazeSpeed
    reboundMaxChain: 3,         // follow-ups per combo (3 = up to 4 hits in a row)
    clashLockoutMul: 1.0,
    shatterMinClosing: 900,     // clean-hit threshold for Core Shatter KO
    slamMinSpeed: 600           // normal impact speed into a wall/obstacle (while shattered + in lockout) that KOs
  },

  input: { stickRadius: 52, kbTurnRate: 14, kbIdleReset: 0.30, padDeadzone: 0.2 },

  cam: {
    spanRest: 1500, spanTop: 2150,   // world units the SHORTER screen side spans
    spanOverMax: 1.8,                // past top speed the view keeps widening, up to this × the rest→top change
    spanMax2P: 3400, fitMargin: 260,
    lookAhead: 0.14, followRate: 7.5, zoomRate: 4.5, minOrbPx: 11, edgeMargin: 220,
    duelFar: 2600, duelNear: 1500,    // bot mode: start / finish pulling the opponent into frame
    duelMaxOut: 0.62                  // ...but never zoom out past this fraction of the normal zoom
  },

  match: { winScore: 3, countdown: 2.4, roundEnd: 2.8, koSlowmo: 0.3, koSlowmoDur: 0.7 },

  bot: {
    lowIntegrity: 45, riftAvoid: 0.6, riftAvoidLow: 1.0,   // look-ahead seconds
    easy: { interval: 0.16, lead: 0.55, engageSpeed: 0.55, dodge: false, dodgeRatio: 1.8, bankChance: 0.08, retreatTime: 0.8, mag: 0.9,  noise: 0.30, reboundChance: 0.35, tactic: 0.5 },
    hard: { interval: 0.06, lead: 1.00, engageSpeed: 0.78, dodge: true,  dodgeRatio: 1.5, bankChance: 0.30, retreatTime: 1.2, mag: 1.0,  noise: 0.04, reboundChance: 0.8, tactic: 1 }
  },

  colors: {
    orb: ['#00e5ff', '#ff3b6b'], orbFill: ['#eafcff', '#ffe6ed'],
    bot: '#ff8c1a', botFill: '#fff0dc', lockout: '#ffd166',     // bot is orange so it never reads as a human P2
    wall: '#00e5ff', pillar: '#35c9ff', monolith: '#ff55ee', rift: '#b04bff',
    rail: '#b6ff3b', boost: '#b6ff3b', bumper: '#ffe14d', chain: '#ffcf3a', tech: '#38e8ff',
    tier: { high: '#37f2a0', mid: '#ffd166', crit: '#ff4d6d' }
  }
};
// Rotational symmetry gives both spawns the same approaches and escape routes.
function nexusMap(){
  const m={name:'Nexus',w:14400,h:9000,refW:14400,refH:9000,riftDepth:180,spawn:[[-1400,0],[1400,0]],
    rifts:[],pillars:[],monoliths:[],bumpers:[],railLines:[],railArcs:[],boosts:[],routes:[],
    wells:[],gates:[],prisms:[]};
  for(const side of ['top','bottom','left','right']){
    m.rifts.push({side,at:.5,width:610});
    if(side==='top'||side==='bottom')for(const at of [.19,.81])m.rifts.push({side,at,width:480});
  }
  for(const sign of [-1,1]){
    const rot=sign===1?0:180;
    const add=(arr,x,y,...p)=>arr.push([x*sign,y*sign,...p]);
    const line=(x,y,X,Y)=>add(m.railLines,x,y,X*sign,Y*sign);
    const arc=(x,y,r,a,b)=>add(m.railArcs,x,y,r,a+rot,b+rot);
    const pad=(x,y,a,l=440,d=175)=>add(m.boosts,x,y,l,d,a+rot);
    // A broad figure eight with entry gaps on both sides of each lobe.
    add(m.wells,0,1240,685);
    add(m.pillars,0,1240,125);
    add(m.routes,0,1240,535);
    arc(0,1240,875,24,156);arc(0,1240,875,204,336);
    pad(0,710,0,380,155);pad(0,1770,180,380,155);
    add(m.prisms,1920,0,104);
    add(m.bumpers,1540,515,74);add(m.bumpers,1540,-515,74);
    // Second crossing and split chicanes on the way to the north/south lanes.
    line(1070,920,1970,1820);line(2100,2300,1280,3120);
    line(-1060,1560,-2060,2560);
    add(m.monoliths,0,2830,750,76,0);
    add(m.prisms,0,3540,127);
    for(const j of [-1,1]){
      add(m.bumpers,660*j,2450,91);add(m.pillars,980*j,3550,123);
      line(1550*j,3630,5260*j,3630);
      pad(2870*j,4050,180,670,215);
      add(m.monoliths,6600*j,3900,820,70,Math.PI/4*j);
    }
    // Long outer returns with an inside cut, two banked entries and a pinball pocket.
    for(const j of [-1,1]){
      const y=2110*j;
      arc(4770,y,1090,-72,72);
      arc(4770,y,1090,122,238);
      add(m.routes,4770,y,780);
      add(m.pillars,4770,y,182);
      add(m.bumpers,4490,y-330,82);add(m.bumpers,5050,y+330,82);
      pad(5530,y,90);pad(4010,y,270);
      line(6260,850*j,6260,2930*j);
      add(m.monoliths,2730,1210*j,630,65,-j*Math.PI/4);
      add(m.prisms,3130,2270*j,121);
    }
    // Switchbacks guarding the side rifts. Straight shots still pass through the middle.
    line(3600,-675,4650,-315);line(3600,675,4650,315);
    pad(4020,0,180,580,172);
    add(m.bumpers,5240,0,115);
    add(m.pillars,5840,425,100);add(m.pillars,5840,-425,100);
    pad(6690,1850,90,615,200);pad(6690,-1850,90,615,200);
    add(m.gates,2650,0,'A','#33ffdb');add(m.gates,2830,3030,'B','#ff8df5');
    add(m.wells,6480,0,470);
  }
  return m;
}
CONFIG.maps.nexus=nexusMap();

// ---- More arenas. All use refW = w and refH = h, so every number is a plain offset from the center.
// Each starts empty and is filled in by a small builder; `blurb` is the menu description.
function arena(name, w, h, extra) {
  return Object.assign({ name, w, h, refW: w, refH: h, riftDepth: 160, rifts: [], pillars: [], monoliths: [], railArcs: [],
    railLines: [], boosts: [], bumpers: [], routes: [], wells: [], gates: [], prisms: [] }, extra);
}
const PI = Math.PI, DEG_ = Math.PI / 180;

// Sumo: a tiny ring where most of every wall is rift. Short, vicious rounds.
function sumoMap() {
  const m = arena('Sumo', 2600, 2000, { riftDepth: 150, spawn: [[-600, 0], [600, 0]],
    blurb: '<b>Sumo.</b> A tiny ring with huge rifts in every wall. Any clean hit can be a ring-out, so keep the middle.' });
  m.rifts.push({ side: 'top', at: .5, width: 900 }, { side: 'bottom', at: .5, width: 900 },
               { side: 'left', at: .5, width: 700 }, { side: 'right', at: .5, width: 700 });
  m.bumpers.push([0, 0, 95]);
  for (const [x, y, a] of [[-1050, -760, PI / 4], [1050, -760, -PI / 4], [-1050, 760, -PI / 4], [1050, 760, PI / 4]]) m.monoliths.push([x, y, 300, 40, a]);
  m.routes = 'ellipse';
  return m;
}

// Gauntlet: a long tube that funnels into rifts at both ends. Speed lanes run behind the rails.
function gauntletMap() {
  const m = arena('Gauntlet', 6800, 2400, { spawn: [[-900, 0], [900, 0]],
    blurb: '<b>Gauntlet.</b> A long tube that funnels into rifts at both ends. Build speed in the outer lanes, then drive your rival down the tube.' });
  m.rifts.push({ side: 'left', at: .5, width: 900 }, { side: 'right', at: .5, width: 900 },
               { side: 'top', at: .5, width: 460 }, { side: 'bottom', at: .5, width: 460 });
  for (const j of [-1, 1]) {
    // rails split the outer lanes from the floor; the pads in the lanes run clockwise
    m.railLines.push([-3000, 950 * j, -500, 950 * j], [500, 950 * j, 3000, 950 * j]);
    m.boosts.push([-1750, 1075 * j, 440, 150, j < 0 ? 0 : 180], [1750, 1075 * j, 440, 150, j < 0 ? 0 : 180]);
    // speed loops around the two cores, and the funnels at the ends
    m.pillars.push([1950 * j, 0, 120]);
    m.routes.push([1950 * j, 0, 560]);
    m.bumpers.push([1950 * j, -380, 70], [1950 * j, 380, 70]);
    m.monoliths.push([3000 * j, -760, 380, 44, j * PI / 5], [3000 * j, 760, 380, 44, -j * PI / 5]);
    // pinball guard in front of the middle rifts
    m.bumpers.push([-260, 700 * j, 80], [260, 700 * j, 80]);
  }
  m.bumpers.push([0, 0, 90]);
  return m;
}

// Vortex: a gravity well spins the middle; a broken outer ring guards the corners and opens onto the rifts.
function vortexMap() {
  const m = arena('Vortex', 5200, 5200, { spawn: [[-1250, -700], [1250, 700]],
    blurb: '<b>Vortex.</b> A gravity well spins the middle. Pads on the outer ring push you clockwise, and the bumpers at its gaps can kick you into a rift.' });
  for (const side of ['top', 'right', 'bottom', 'left']) m.rifts.push({ side, at: .5, width: 620 });
  m.wells.push([0, 0, 1100]);
  m.pillars.push([0, 0, 160]);
  m.railArcs.push([0, 0, 700, 20, 160], [0, 0, 700, 200, 340]);
  m.boosts.push([0, -470, 300, 140, 0], [0, 470, 300, 140, 180]);
  m.routes.push([0, 0, 470], [0, 0, 1750]);
  for (let k = 0; k < 4; k++) {
    const a = 45 + 90 * k, r = a * DEG_;                 // diagonals: the ring arcs and their clockwise pads
    m.railArcs.push([0, 0, 2000, a - 26, a + 26]);
    m.boosts.push([Math.round(Math.cos(r) * 1750), Math.round(Math.sin(r) * 1750), 380, 160, a + 90]);
    const g = (90 * k) * DEG_;                           // sides: bumpers in the gaps, posts in the corners
    m.bumpers.push([Math.round(Math.cos(g) * 1550), Math.round(Math.sin(g) * 1550), 72]);
    m.pillars.push([Math.round(Math.cos(r) * 2950), Math.round(Math.sin(r) * 2950), 90]);
  }
  return m;
}
// Crossfire: warp gates link opposite corners. A cross of barriers splits the floor.
function crossfireMap() {
  const m = arena('Crossfire', 6000, 3800, { spawn: [[-700, -500], [700, 500]],
    blurb: '<b>Crossfire.</b> Warp gates link opposite corners: dive in and come out behind your rival. Smash the coral prisms in front of them at speed.' });
  m.rifts.push({ side: 'top', at: .5, width: 520 }, { side: 'bottom', at: .5, width: 520 },
               { side: 'left', at: .5, width: 440 }, { side: 'right', at: .5, width: 440 });
  m.gates.push([-2250, -1250, 'A', '#33ffdb'], [2250, 1250, 'A', '#33ffdb'], [2250, -1250, 'B', '#ff8df5'], [-2250, 1250, 'B', '#ff8df5']);
  m.pillars.push([0, 0, 140]);
  m.routes.push([0, 0, 620]);
  m.boosts.push([0, -620, 320, 140, 0], [0, 620, 320, 140, 180]);
  for (const j of [-1, 1]) {
    m.monoliths.push([0, 1200 * j, 640, 60, PI / 2], [1650 * j, 0, 860, 60, 0]);
    m.bumpers.push([-260, 1450 * j, 72], [260, 1450 * j, 72]);
    m.railLines.push([-1500, 1650 * j, -600, 1650 * j], [600, 1650 * j, 1500, 1650 * j]);
    for (const i of [-1, 1]) m.prisms.push([1800 * i, 1000 * j, 110]);
    m.boosts.push([2500 * j, -500 * j, 380, 150, j > 0 ? 90 : 270]);   // side lanes, clockwise
  }
  return m;
}
Object.assign(CONFIG.maps, { sumo: sumoMap(), gauntlet: gauntletMap(), vortex: vortexMap(), crossfire: crossfireMap() });
CONFIG.maps.classic.blurb = '<b>Classic.</b> An open dueling floor. Bank off angled walls and line up a shot at a purple rift.';
CONFIG.maps.xl.blurb = '<b>XL.</b> Four outer hooks and a central ring. Chain boosts and take a shortcut between the rails.';
CONFIG.maps.circuit.blurb = '<b>Circuit.</b> Three loops, boost lanes and bumper pockets. Skim just off a rail to gain speed.';

// Game-wide overrides from tuning.json (repo root), baked into the build. Keys are dotted paths into
// CONFIG, e.g. "combat.damageMul". Applied before DEFAULTS, so the Tune panel's reset returns to them.
export const TUNED_KEYS = [];
for (const [path, v] of Object.entries(TUNING_FILE)) {
  if (path.startsWith('_')) continue;
  const keys = path.split('.'), last = keys.pop();
  const obj = keys.reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), CONFIG);
  if (!obj || typeof obj[last] !== typeof v) { console.warn(`tuning.json: ignoring "${path}" (unknown setting or wrong type)`); continue; }
  obj[last] = v; TUNED_KEYS.push(path);
}

export const DEFAULTS = JSON.parse(JSON.stringify(CONFIG));
export const STEP = 1 / CONFIG.sim.hz;
