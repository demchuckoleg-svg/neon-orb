import { CONFIG } from '../config.js';
import { DEG, TAU, clamp, lerp } from '../math.js';
import { createWorld } from '../sim/world.js';
import { startMatch } from '../sim/orbs.js';
import { canvas, ctx, setWorld, ui, world } from '../state.js';
import { Input } from '../input.js';
import { V, clock } from '../render/core.js';
import { Settings, setQuality, setReduceFlash, setSound } from '../render/settings.js';
import { makeCanvas } from '../render/colors.js';
import { Fx } from '../render/fx.js';
import { Cam } from '../render/camera.js';
import { DynRes } from '../render/speed.js';
import { resetPhaseSync } from './endcard.js';
import { Tut } from '../tutorial.js';
import { resetLoopClock } from '../main.js';

// ===== END VFX SEAM =====

// =====================================================================
//  UI — menu, tuning panel, DOM sync, resize
// =====================================================================
export const $ = id => document.getElementById(id);
export const menuState = { mode: 'bot', diff: 'easy', map: 'nexus', matchup: 'hard-hard' };

export function applyCanvasSize() {
  V.dpr = V.dprDev * DynRes.rs;
  canvas.width = Math.max(1, Math.round(V.W * V.dpr)); canvas.height = Math.max(1, Math.round(V.H * V.dpr));
  ctx.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
}
export function resize() {
  V.dprDev = Math.min(window.devicePixelRatio || 1, 2);
  V.W = window.innerWidth; V.H = window.innerHeight;
  applyCanvasSize();
  const cs = getComputedStyle($('safe'));
  V.safe.top = parseFloat(cs.paddingTop) || 0; V.safe.right = parseFloat(cs.paddingRight) || 0;
  V.safe.bottom = parseFloat(cs.paddingBottom) || 0; V.safe.left = parseFloat(cs.paddingLeft) || 0;
  Cam.snap();
  if(ui.menuOpen){menuSky();drawAtlas()}
  else if(world.phase==='matchEnd')resetPhaseSync();
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 120));

// Under the menu, render a still long exposure instead of running the match.
function menuSky(){
  if(!ui.menuOpen)return;
  const w=V.W,h=V.H;
  ctx.setTransform(V.dpr,0,0,V.dpr,0,0);ctx.globalAlpha=1;
  ctx.globalCompositeOperation='source-over';ctx.fillStyle='#020617';ctx.fillRect(0,0,w,h);
  let seed=444;
  const rand=()=>((seed=seed*16807%2147483647)/2147483647);
  for(let i=0;i<Math.floor(w*h/1600);i++){
    ctx.fillStyle='rgba(151,213,255,'+(.35+.65*rand())+')';
    const k=rand()*1.7;ctx.fillRect(rand()*w,rand()*h,k,k);
  }
  ctx.globalCompositeOperation='lighter';
  for(let i=0;i<2;i++){
    const c=i?'#ff8b29':'#00e7ff';
    const x=i?w*.921:w*.079,y=i?h*.29:h*.71,r=clamp(w*.022,18,42);
    ctx.save();ctx.translate(x,y);
    ctx.rotate(i?2.36:-.79);
    for(let n=0;n<3;n++){
      const radius=r*[18,4,1.3][n],g=ctx.createRadialGradient(0,0,0,0,0,radius);
      g.addColorStop(0,c);g.addColorStop(1,c+'00');ctx.globalAlpha=n ? .9:.32;
      ctx.fillStyle=g;ctx.fillRect(-radius,-radius,2*radius,2*radius);
    }
    ctx.lineCap='round';
    for(let j=0;j<68;j++){
      const dy=(rand()-.5)*r*3,dist=rand()*w*.38;
      ctx.lineWidth=j<8?rand()*r*.8:rand()*1.8;
      ctx.strokeStyle=c;ctx.globalAlpha=rand()*.45;
      ctx.beginPath();ctx.moveTo(-dist,dy*4+dist*.23);ctx.quadraticCurveTo(-dist*.26,dy,-rand()*r,dy*.54);ctx.stroke();
    }
    ctx.globalAlpha=1;ctx.beginPath();ctx.arc(0,0,r,0,TAU);ctx.lineWidth=r*.11;ctx.strokeStyle=c;ctx.stroke();
    ctx.fillStyle='#c6faff';ctx.beginPath();ctx.arc(0,0,r*.64,0,TAU);ctx.fill();
    ctx.restore();
  }
  ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
}

export let route=0,atlasBase=null,atlasPaths=[];
const hints=[
 '<b>Giant arena.</b> Skim walls without touching for speed. Warp through matching gates or smash coral prisms at speed.',
 '<b>Core loops.</b> Enter through the side gaps. Follow the green pads clockwise and let the blue wells bend your turn.',
 '<b>Outer loop.</b> Run clockwise, just clear of the walls. Keep a narrow gap for speed and cut inside at the rail breaks.',
 '<b>Warp run.</b> Hit a coral prism at speed, then cross gate A. You’ll come out behind your rival with your speed intact.'
];
function drawAtlas(){
  const m=CONFIG.maps[menuState.map],nexus=menuState.map==='nexus';
  $('mapname').textContent=m.name+(nexus?'  /  Giant':'');
  $('size').textContent=m.w.toLocaleString('en-US')+' × '+m.h.toLocaleString('en-US');
  $('paths').hidden=!nexus;
  $('route-info').innerHTML=nexus?hints[route]:({
    xl:'<b>XL.</b> Four outer hooks and a central ring. Chain boosts and take a shortcut between the rails.',
    classic:'<b>Classic.</b> An open dueling floor. Bank off angled walls and line up a shot at a purple rift.',
    circuit:'<b>Circuit.</b> Three loops, boost lanes and bumper pockets. Skim just off a rail to gain speed.'
  })[menuState.map];
  const el=$('atlas'),W=el.clientWidth,H=el.clientHeight;
  if(!W||!H)return;
  const d=Math.min(2.5,Math.max(1.5,devicePixelRatio));
  el.width=Math.round(W*d);el.height=Math.round(H*d);
  const c=makeCanvas(el.width,el.height),g=c.getContext('2d');
  atlasBase=c;atlasPaths=[];g.scale(d,d);
  const s=Math.min((W-14)/m.w,(H-16)/m.h),a=m.w*s/2,b=m.h*s/2,sx=m.w/m.refW*s,sy=m.h/m.refH*s;
  g.translate(W/2,H/2);g.lineCap='round';g.lineJoin='round';
  function stroke(col,weight=1,blur=0){
    g.shadowColor=col;g.shadowBlur=blur*d;g.lineWidth=weight;g.strokeStyle=col;g.stroke();g.shadowBlur=0;
  }
  function line(x,y,X,Y,col,w,blur){g.beginPath();g.moveTo(x,y);g.lineTo(X,Y);stroke(col,w,blur)}
  function dot(x,y,r,col,blur=0){g.beginPath();g.arc(x,y,r,0,TAU);g.fillStyle=col;g.shadowColor=col;g.shadowBlur=blur*d;g.fill();g.shadowBlur=0}
  const bg=g.createRadialGradient(0,0,0,0,0,a);
  bg.addColorStop(0,'#0e2440');bg.addColorStop(1,'#040b19');g.fillStyle=bg;g.fillRect(-a,-b,a*2,b*2);
  for(let i=-11;i<12;i++)line(a*i/12,-b,a*i/12,b,'#22456a66',.55);
  for(let i=-6;i<7;i++)line(-a,b*i/7,a,b*i/7,'#22456a66',.55);
  g.beginPath();g.rect(-a,-b,2*a,2*b);stroke('#45c9fd',1.2,5);
  for(const r of m.rifts){
    const t=r.at*2-1,w=r.width*s/2;
    if(r.side==='left'||r.side==='right'){
      const x=r.side==='left'?-a:a;line(x,b*t-w,x,b*t+w,'#c467ff',3,6);
    }else{
      const y=r.side==='top'?-b:b;line(a*t-w,y,a*t+w,y,'#c467ff',3,6);
    }
  }
  g.globalAlpha=route ? .52:1;
  for(const [x,y,R,start,end] of m.railArcs){g.beginPath();g.arc(x*s,y*s,R*s,start*DEG,end*DEG);stroke('#adfa56',1.45,3)}
  for(const [x,y,X,Y] of m.railLines)line(x*s,y*s,X*s,Y*s,'#adfa56',1.45,3);
  for(const [x,y,w,h,ang] of m.monoliths){
    const u=w*Math.cos(ang)*sx/2,v=w*Math.sin(ang)*sy/2;line(x*sx-u,y*sy-v,x*sx+u,y*sy+v,'#ff61e8',2,3);
  }
  for(const [x,y,r] of m.pillars){dot(x*sx,y*sy,Math.max(2.5,r*sx),'#2fc9ff',5);dot(x*sx,y*sy,Math.max(1,r*sx-1.6),'#0a1c30')}
  for(const [x,y,r] of m.bumpers)dot(x*s,y*s,Math.max(1.75,r*s),'#ffdf45',3);
  for(const [x,y,r] of m.wells||[]){g.beginPath();g.arc(x*s,y*s,r*s,0,TAU);stroke('#527aff',1.3,4)}
  for(const [x,y,l,h,ang] of m.boosts){
    g.save();g.translate(x*s,y*s);g.rotate(ang*DEG);
    for(const j of [-2,1]){g.beginPath();g.moveTo(j-1,-1.8);g.lineTo(j+1,0);g.lineTo(j-1,1.8);stroke('#affc56',1)}
    g.restore();
  }
  for(const [x,y] of m.prisms||[]){
    g.save();g.translate(x*s,y*s);g.rotate(Math.PI/4);g.fillStyle='#ff7658';g.fillRect(-2.2,-2.2,4.4,4.4);g.restore()
  }
  g.globalAlpha=1;
  for(const [x,y,id,col] of m.gates||[]){
    dot(x*s,y*s,6.6,col,5);dot(x*s,y*s,5.6,'#031725');g.fillStyle=col;g.font='bold 9px monospace';g.textAlign='center';g.textBaseline='middle';g.fillText(id,x*s,y*s);
  }
  if(!route)for(let i=0;i<2;i++){
    const [x,y]=m.spawn[i],c=i?(menuState.mode!=='2p'?'#ff8c1a':'#ff396e'):'#00edff';
    dot(x*s,y*s,5,c,11);dot(x*s,y*s,2.7,'white');
  }
  function path(fn,n=240){
    const pts=[];g.beginPath();
    for(let i=0;i<=n;i++){const [x,y]=fn(i/n);g.lineTo(x*s,y*s);pts.push([x*s,y*s])}
    stroke('#efffff',1.55,5);atlasPaths.push(pts)
  }
  if(route===1)for(const j of [-1,1])path(t=>[j*530*Math.cos(TAU*t),j*(1240+530*Math.sin(TAU*t))]);
  if(route===2)path(t=>{
    const v=[[0,-4050],[5430,-4050],[6690,-2980],[6690,2980],[5430,4050],[-5430,4050],[-6690,2980],[-6690,-2980],[-5430,-4050],[0,-4050]];
    const k=Math.min(8,Math.floor(t*9));return v[k].map((x,i)=>lerp(x,v[k+1][i],t*9-k));
  },360);
  if(route===3)path(t=>[lerp(-2450,2650,t),0]);
  paintAtlas();
}
export function paintAtlas(){
  if(!atlasBase)return;
  const el=$('atlas'),g=el.getContext('2d');
  g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,el.width,el.height);g.drawImage(atlasBase,0,0);
  if(!atlasPaths.length)return;
  const d=el.width/el.clientWidth;
  g.setTransform(d,0,0,d,el.width/2,el.height/2);
  for(const pts of atlasPaths){
    const t=Settings.reduceFlash ? .26:(clock/(route===2?6:2.5))%1;
    const [x,y]=pts[Math.floor(t*(pts.length-1))];
    g.shadowBlur=7*d;g.shadowColor='#12efff';g.fillStyle='#ffffff';g.beginPath();g.arc(x,y,3.8,0,TAU);g.fill();
  }
  g.shadowBlur=0;
}
function chooseRoute(n){
  route=n;setSeg('paths','path',String(n));drawAtlas();
}
for(const btn of $('paths').children)btn.onclick=()=>chooseRoute(+btn.dataset.path);
export function updateHelp(){
  const two=menuState.mode==='2p',watch=menuState.mode==='watch';
  $('diff-wrap').hidden=two||watch;$('matchup-wrap').hidden=!watch;$('players').classList.toggle('hidden',!two);
  $('tip').textContent=two?'P1 on the left  ·  P2 on the right':watch?'Sit back while two bots fight it out  ·  Esc for menu':'Move cursor or drag to steer  ·  WASD, arrows or left stick';
  $('help').innerHTML='<p><b>New here?</b> Press <b>Tutorial</b> for five short combat drills. Choose <b>Bot vs Bot</b> to watch two bots fight; the 1× button in the corner changes playback speed.</p>'+
    '<p><b>First to three.</b> Force your rival through a purple rift, or drain their core and finish with a hard hit or wall slam.</p>'+
    '<p><b>One stick.</b> Drag anywhere to steer. Hold your direction to accelerate. Flick back to reverse at speed, or aim back at your rival just after a hit to chain a rebound. The ring around your orb turns gold when the rebound flick is ready.</p>'+
    '<p><b>Rail-Kick.</b> Ride a green rail to build speed. Flick 180° while on or next to a rail to kick off it the other way at boosted speed. Good for turning on a chaser. The thin arc around your orb fills while your next kick recharges.</p>'+
    '<p><b>Wall skim.</b> Steer parallel to a wall, rail or pink barrier with a gap of less than 1¼ orb widths. A light strip marks the boost. Closer runs give up to 18% extra top speed. Touching the surface cuts it.</p>'+
    '<p><b>Nexus.</b> Lettered gates connect opposite sides. Blue wells curve your approach. Break coral prisms above 70% of top speed. They return after six seconds.</p>'+
    '<p><b>Local play.</b> Drag on your own half, use two gamepads, or use WASD and arrows. Esc pauses or resumes.</p>';
  chooseRoute(0);
}
function showSheet(help){
  $('help').hidden=!help;$('controls').hidden=help;
  $('sheet-title').textContent=help?'How to play':'Settings';$('sheet').showModal();
}
$('how').onclick=()=>showSheet(true);
$('options').onclick=()=>showSheet(false);
$('close').onclick=()=>$('sheet').close();

function setSeg(segId, attr, val) {
  document.querySelectorAll(`#${segId} button`).forEach(b => b.classList.toggle('active', b.dataset[attr] === val));
}
document.querySelectorAll('#seg-mode button').forEach(b => b.onclick = () => { menuState.mode = b.dataset.mode; setSeg('seg-mode', 'mode', menuState.mode); updateHelp(); });
document.querySelectorAll('#seg-diff button').forEach(b => b.onclick = () => { menuState.diff = b.dataset.diff; setSeg('seg-diff', 'diff', menuState.diff); });
document.querySelectorAll('#seg-matchup button').forEach(b => b.onclick = () => { menuState.matchup = b.dataset.mu; setSeg('seg-matchup', 'mu', menuState.matchup); });
document.querySelectorAll('#seg-map button').forEach(b => b.onclick = () => { menuState.map = b.dataset.map; setSeg('seg-map', 'map', menuState.map); updateHelp(); });

export function beginMatch() {
  resetLoopClock();
  setWorld(createWorld(menuState.mode, menuState.mode === 'watch' ? menuState.matchup : menuState.diff, menuState.map));
  startMatch(world);
  Fx.clear(); Input.reset(); Cam.snap();
  setMenu(false);
}
export function setMenu(open) {
  ui.menuOpen=open;Input.reset();
  $('menu').classList.toggle('hidden',!open);
  $('topbtns').classList.toggle('hidden',open);
  $('tuning-panel').classList.remove('open');
  const resumable=world.phase!=='menu' && world.phase!=='matchEnd';
  $('btn-resume').classList.toggle('hidden',!resumable);
  $('btn-fight').textContent=resumable?'NEW MATCH':'FIGHT';
  $('btn-speed').classList.toggle('hidden',world.mode!=='watch');
  Tut.sync();
  if(open){
    $('endcard').classList.add('hidden');
    menuSky();drawAtlas();
  }else resetPhaseSync();
}

export function syncVfxUi() {
  setSeg('seg-quality', 'q', Settings.quality);
  const ab = document.querySelector('#seg-quality button[data-q="auto"]');
  if (ab) ab.textContent = Settings.quality === 'auto' && Settings.level === 'low' ? 'Auto·Low' : 'Auto';
  const rb = $('btn-reduce');
  rb.textContent = `Reduce flashes & shake: ${Settings.reduceFlash ? 'On' : 'Off'}`;
  rb.classList.toggle('active', Settings.reduceFlash);
  const sb = $('btn-sound');
  sb.textContent = `Sound: ${Settings.sound ? 'On' : 'Off'}`;
  sb.classList.toggle('active', Settings.sound);
}
document.querySelectorAll('#seg-quality button').forEach(b => b.onclick = () => { setQuality(b.dataset.q); syncVfxUi(); });
$('btn-reduce').onclick = () => { setReduceFlash(!Settings.reduceFlash); syncVfxUi(); };
$('btn-sound').onclick = () => { setSound(!Settings.sound); syncVfxUi(); };
$('btn-fight').onclick = beginMatch;
$('btn-resume').onclick = () => setMenu(false);
$('btn-menu').onclick = () => setMenu(true);
$('btn-rematch').onclick = () => {
  if (world.mode === 'tutorial') { menuState.mode = 'bot'; setSeg('seg-mode', 'mode', 'bot'); updateHelp(); }   // "Fight a bot"
  beginMatch();
};
$('btn-tutorial').onclick = () => Tut.start();
$('tut-skip').onclick = () => Tut.skip();
const SPEEDS = [1, 2, 0.5];
$('btn-speed').onclick = () => {
  ui.speed = SPEEDS[(SPEEDS.indexOf(ui.speed) + 1) % SPEEDS.length];
  $('btn-speed').textContent = (ui.speed === 0.5 ? '½' : ui.speed) + '×';
};
$('btn-end-menu').onclick = () => setMenu(true);
$('btn-tuning').onclick = () => $('tuning-panel').classList.toggle('open');
