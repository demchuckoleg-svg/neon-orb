import { CONFIG } from '../config.js';
import { clamp } from '../math.js';

// ---- Navigation grid (bot pathfinding). A cell is blocked if an orb centered there would touch a static.
export function buildNav(w) {
  const N = CONFIG.nav, cs = N.cell, A = w.arena, R = CONFIG.stats.r + N.clearance;
  const gw = Math.ceil(A.w / cs), gh = Math.ceil(A.h / cs);
  const block = new Uint8Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const x = (gx + 0.5) * cs, y = (gy + 0.5) * cs;
    if (x < R || y < R || x > A.w - R || y > A.h - R) { block[gy * gw + gx] = 1; continue; }
    for (const c of w.statics) {
      if (x < c.minx - R || x > c.maxx + R || y < c.miny - R || y > c.maxy + R) continue;
      let d;
      if (c.t === 1) d = Math.hypot(x - c.x, y - c.y) - c.pr;
      else { const u = clamp((x - c.ax) * c.dx + (y - c.ay) * c.dy, 0, c.len); d = Math.hypot(x - (c.ax + c.dx * u), y - (c.ay + c.dy * u)); }
      if (d < R) { block[gy * gw + gx] = 1; break; }
    }
  }
  return { cs, gw, gh, block, g: new Float32Array(gw * gh), f: new Float32Array(gw * gh), from: new Int32Array(gw * gh),
    seen: new Uint32Array(gw * gh), closed: new Uint32Array(gw * gh), stamp: 0, heap: new Int32Array(gw * gh * 4) };
}
// Distance from a point to the nearest static surface (segments and point radii).
export function staticClearance(w, x, y) {
  let best = 1e9;
  for (const c of w.statics) {
    let d;
    if (c.t === 1) d = Math.hypot(x - c.x, y - c.y) - c.pr;
    else {
      const u = clamp((x - c.ax) * c.dx + (y - c.ay) * c.dy, 0, c.len);
      d = Math.hypot(x - (c.ax + c.dx * u), y - (c.ay + c.dy * u));
    }
    if (d < best) best = d;
  }
  return best;
}
// Can an orb (radius r + pad) travel in a straight line from a to b without touching a static?
export function navClear(w, ax, ay, bx, by, pad) {
  const R = CONFIG.stats.r + pad, dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy);
  if (L < 1) return true;
  const ux = dx / L, uy = dy / L;
  const minx = Math.min(ax, bx) - R, maxx = Math.max(ax, bx) + R, miny = Math.min(ay, by) - R, maxy = Math.max(ay, by) + R;
  for (const c of w.statics) {
    if (c.maxx < minx || c.minx > maxx || c.maxy < miny || c.miny > maxy) continue;
    if(c.kind==='prism'&&c.ref.down>0)continue;
    if (c.t === 1) {
      const u = clamp((c.x - ax) * ux + (c.y - ay) * uy, 0, L);
      if (Math.hypot(ax + ux * u - c.x, ay + uy * u - c.y) < R + c.pr) return false;
    } else if (segSegDist(ax, ay, bx, by, c.ax, c.ay, c.bx, c.by) < R) return false;
  }
  return true;
}
function segSegDist(ax, ay, bx, by, cx, cy, dx, dy) {
  // segments intersect?
  const d1 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx), d2 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  const d3 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax), d4 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  if (((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0))) return 0;
  return Math.min(ptSeg(ax, ay, cx, cy, dx, dy), ptSeg(bx, by, cx, cy, dx, dy), ptSeg(cx, cy, ax, ay, bx, by), ptSeg(dx, dy, ax, ay, bx, by));
}
function ptSeg(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy;
  const t = L2 > 0 ? clamp(((px - ax) * vx + (py - ay) * vy) / L2, 0, 1) : 0;
  return Math.hypot(px - ax - vx * t, py - ay - vy * t);
}
function navCell(nav, x, y) {
  return [clamp(Math.floor(x / nav.cs), 0, nav.gw - 1), clamp(Math.floor(y / nav.cs), 0, nav.gh - 1)];
}
// Nearest free cell (spiral search) so targets inside obstacles still resolve.
function navFree(w, gx, gy, px, py) {
  const {cs,gw,gh,block}=w.nav;
  let backup=-1, shortest=Infinity;
  for(let r=0;r<8;r++) {
    let pick=-1, best=Infinity;
    for(let y=Math.max(0,gy-r);y<=Math.min(gh-1,gy+r);y++){
      for(let x=Math.max(0,gx-r);x<=Math.min(gw-1,gx+r);x++){
        if(Math.max(Math.abs(x-gx),Math.abs(y-gy))!==r||block[y*gw+x])continue;
        const cx=(x+.5)*cs,cy=(y+.5)*cs,d=(cx-px)**2+(cy-py)**2;
        if(d<shortest){shortest=d;backup=y*gw+x;}
        if(d<best&&navClear(w,px,py,cx,cy,-1)){best=d;pick=y*gw+x;}
      }
    }
    if(pick>=0)return pick;
    if(r>=2 && backup>=0)return backup;
  }
  return backup;
}
// A* on the 8-connected grid (deterministic). `cost(x,y)` adds a per-cell penalty (e.g. rift danger).
// Returns world-space waypoints (cell centers) from start to goal, or [] if unreachable.
export function navPath(w, sx, sy, tx, ty, riftPenalty) {
  const nav = w.nav, gw = nav.gw, cs = nav.cs;
  const s0 = navCell(nav, sx, sy), t0 = navCell(nav, tx, ty);
  const S = navFree(w, s0[0], s0[1],sx,sy), T = navFree(w, t0[0], t0[1],tx,ty);
  if (S < 0 || T < 0) return [];
  const st = ++nav.stamp, g = nav.g, f = nav.f, from = nav.from, seen = nav.seen, closed = nav.closed, heap = nav.heap;
  const Tx = T % gw, Ty = (T / gw) | 0;
  const h = i => { const x = i % gw, y = (i / gw) | 0, ax = Math.abs(x - Tx), ay = Math.abs(y - Ty); return (ax + ay + (Math.SQRT2 - 2) * Math.min(ax, ay)); };
  let hn = 0;
  const push = i => { let k = hn++; heap[k] = i; while (k > 0) { const p = (k - 1) >> 1; if (f[heap[p]] <= f[i]) break; heap[k] = heap[p]; heap[p] = i; k = p; } };
  const pop = () => { const top = heap[0], last = heap[--hn]; let k = 0;
    if (hn > 0) { heap[0] = last; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k;
      if (l < hn && f[heap[l]] < f[heap[m]]) m = l; if (r < hn && f[heap[r]] < f[heap[m]]) m = r;
      if (m === k) break; const tmp = heap[k]; heap[k] = heap[m]; heap[m] = tmp; k = m; } }
    return top; };
  g[S] = 0; f[S] = h(S); from[S] = -1; seen[S] = st; push(S);
  let found = false, iter = 0;
  const rifts = w.rifts, A = w.arena;
  while (hn > 0 && iter++ < 14000) {
    const cur = pop();
    if (closed[cur] === st) continue;
    closed[cur] = st;
    if (cur === T) { found = true; break; }
    const cx = cur % gw, cy = (cur / gw) | 0;
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      if (!ox && !oy) continue;
      const nx = cx + ox, ny = cy + oy;
      if (nx < 0 || ny < 0 || nx >= gw || ny >= nav.gh) continue;
      const ni = ny * gw + nx;
      if (nav.block[ni] || closed[ni] === st) continue;
      if (ox && oy && (nav.block[cy * gw + nx] || nav.block[ny * gw + cx])) continue;   // no corner cutting
      let step = ox && oy ? Math.SQRT2 : 1;
      if (riftPenalty > 0) {
        const wx = (nx + 0.5) * cs, wy = (ny + 0.5) * cs;
        for (const r of rifts) {
          const d = Math.hypot(wx - r.mx, wy - r.my);
          if (d < r.width) step += riftPenalty * (1 - d / r.width);
        }
      }
      const ng = g[cur] + step;
      if (seen[ni] === st && ng >= g[ni]) continue;
      seen[ni] = st; g[ni] = ng; f[ni] = ng + h(ni); from[ni] = cur; push(ni);
    }
  }
  if (!found) return [];
  const pts = [];
  for (let i = T; i !== -1 && pts.length < 400; i = from[i]) pts.push({ x: (i % gw + 0.5) * cs, y: (((i / gw) | 0) + 0.5) * cs });
  pts.reverse();
  pts[pts.length - 1] = { x: tx, y: ty };
  return pts;
}
