import { clamp } from '../math.js';
import { addPoint } from './orbs.js';

// =====================================================================
//  SIM — DOM-free. No Math.random, no window/document/performance.
//  Entry point: stepWorld(world, inputs, dt)
// =====================================================================
export function pushEvent(w, e) { if (w.events.length < 512) w.events.push(e); }

export function addNexusObjects(w){
  const A=w.arena,m=w.map;
  w.gates=(m.gates||[]).map(([x,y,id,color])=>({x:x+A.cx,y:y+A.cy,id,color,r:158}));
  for(const g of w.gates)g.other=w.gates.find(k=>k!==g && k.id===g.id);
  w.wells=(m.wells||[]).map(([x,y,r])=>({x:x+A.cx,y:y+A.cy,r}));
  w.prisms=(m.prisms||[]).map(([x,y,r])=>{
    const p={x:x+A.cx,y:y+A.cy,r,down:0,flash:0};
    addPoint(w,p.x,p.y,r,'prism',p);
    return p;
  });
}
export function resetDrive(o){
  o.portalLock=0;o.warped=false;
  o.skim=0;o.skimTime=0;o.skimLock=0;o.skimExtra=0;o.skimFace=null;
  o.grinding=0;o.railGrace=0;o.railNx=0;o.railNy=0;
  o.snapBuf=0;o.snapBufX=0;o.snapBufY=0;
}
export function driveEvent(w,o,type,x=o.x,y=o.y,color){
  const sp=Math.hypot(o.vx,o.vy)||1;
  pushEvent(w,{type,a:o.id,b:1-o.id,x,y,speed:sp,nx:o.vx/sp,ny:o.vy/sp,intensity:.65,color});
}
// Measure from the orb's rim to a finite solid face. A rift, corner tip
// or a nearby player cannot supply a drafting surface.
export const SKIM = { reach:70, maxGain:.18, delay:.065, ramp:.28, cooldown:.32 };
export function endSkim(o){
  o.skim=0;o.skimTime=0;o.skimFace=null;
}
export function touchSurface(o, soft){
  // Only forfeit overspeed earned by skimming. Leave pad boosts and
  // knockback alone, and prevent the bounce itself from charging a skim.
  // Shallow scrapes forgive part of the skim bonus instead of wiping everything on a 1px brush.
  const sp=Math.hypot(o.vx,o.vy);
  const loss=soft?0.4:1;
  if(o.skimExtra>0 && sp>o.stats.topSpeed){
    const drop=o.skimExtra*loss;
    const keep=Math.max(o.stats.topSpeed,sp-drop)/sp;
    o.vx*=keep;o.vy*=keep;
  }
  endSkim(o);
  o.skimExtra=soft?o.skimExtra*(1-loss):0;
  o.skimLock=soft?SKIM.cooldown*0.38:SKIM.cooldown;
}
export function updateSkim(w,o,dt){
  o.skimLock=Math.max(0,o.skimLock-dt);
  const sp=Math.hypot(o.vx,o.vy),top=o.stats.topSpeed;
  o.skimExtra=clamp(sp-top,0,o.skimExtra);
  if(o.skimLock>0||o.lockoutTimer>0||o.onPad>=0||sp<top*.32||o.inMag<.42||
     o.vx*o.inX+o.vy*o.inY<sp*.88)return endSkim(o);
  let face=null, gap=SKIM.reach, side=1;
  const reach=o.r+gap;
  for(const s of w.skimFaces){
    if(o.x<s.minx-reach||o.x>s.maxx+reach||o.y<s.miny-reach||o.y>s.maxy+reach)continue;
    const x=o.x-s.ax,y=o.y-s.ay;
    // Allow a tiny overlap at seams of the tessellated curved rails.
    const u=x*s.dx+y*s.dy, seam=s.ref.type==='arc'?4:0;
    if(u< -seam||u>s.len+seam)continue;
    const d=x*s.nx+y*s.ny, clear=Math.abs(d)-o.r;
    if(clear<=.5)return touchSurface(o);
    if(clear>=gap || Math.abs(o.vx*s.nx+o.vy*s.ny)>sp*.28 ||
       Math.abs(o.inX*s.nx+o.inY*s.ny)>.29)continue;
    gap=clear;face=s;side=Math.sign(d);
  }
  if(!face)return endSkim(o);
  if(o.skimFace && o.skimFace.ref!==face.ref)endSkim(o);
  o.skimFace=face;o.skimSide=side;
  o.skimTime+=dt;
  const charge=clamp((o.skimTime-SKIM.delay)/SKIM.ramp,0,1);
  const proximity=clamp((SKIM.reach-gap)/(SKIM.reach-6),0,1);
  o.skim=proximity*charge*(2-charge);
}
export function drive(w,o,dt){
  o.warped=false;
  o.portalLock=Math.max(0,o.portalLock-dt);
  const sp=Math.hypot(o.vx,o.vy);
  for(const b of w.wells){
    const dx=b.x-o.x,dy=b.y-o.y,d=Math.hypot(dx,dy);
    if(d>=b.r||d<1||sp<150)continue;
    // Rotate, don't accelerate. Even a slow orb can steer back out.
    const pull=(1-d/b.r)*6.5*(o.vx*dy-o.vy*dx)/(Math.hypot(o.vx,o.vy)*d)*dt;
    const a=Math.cos(pull),s=Math.sin(pull),vx=o.vx;
    o.vx=vx*a-o.vy*s;o.vy=vx*s+o.vy*a;
  }
}
export function transit(w,o){
  if(o.portalLock>0||!o.alive)return;
  for(const g of w.gates){
    if(Math.hypot(o.x-g.x,o.y-g.y)>g.r)continue;
    const to=g.other,sp=Math.hypot(o.vx,o.vy);
    if(sp<1)return;
    const dx=o.vx/sp,dy=o.vy/sp,dist=g.r+o.r+14;
    const x=to.x+dist*dx,y=to.y+dist*dy,f=w.orbs[1-o.id];
    if(Math.hypot(f.x-x,f.y-y)<o.r+f.r)continue;
    driveEvent(w,o,'warp',g.x,g.y,g.color);
    o.px=o.x=x;o.py=o.y=y;o.warped=true;o.portalLock=.85;
    endSkim(o);o.onPad=-1;
    if(o.ai){o.ai.timer=0;o.ai.path=[];o.ai.via=-1;o.ai.until=0;}
    driveEvent(w,o,'warp',to.x,to.y,to.color);
    return;
  }
}
export function restorePrisms(w,dt){
  for(const p of w.prisms){
    p.flash=Math.max(0,p.flash-3*dt);
    if(p.down<=0)continue;
    p.down-=dt;
    if(p.down<=0)p.down=w.orbs.some(o=>Math.hypot(o.x-p.x,o.y-p.y)<p.r+o.r+60) ? .24:0;
  }
}
