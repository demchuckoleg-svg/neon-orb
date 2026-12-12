              // this frame's world->screen transform (zoom + shake offset)

// ---- Settings: quality tier + photosensitivity (persisted when storage is allowed) ----------
export const QP = {
  high: { name: 'high', maxParticles: 600, spriteMax: 256, trailPts: 44, trailAge: 0.30, stageScale: 0.55, emberEvery: 0.035,
          lightPool: true, speedLines: 26, sparkMul: 0.53, shards: 26, ifLines: 56, vignette: true, shardGlow: true, post: true, bloom: 1, tech: true },
  low:  { name: 'low',  maxParticles: 200, spriteMax: 64,  trailPts: 16, trailAge: 0.24, stageScale: 0.32, emberEvery: 0.09,
          lightPool: false, speedLines: 10, sparkMul: 0.29, shards: 12, ifLines: 28, vignette: false, shardGlow: false, post: false, bloom: 0, tech: false }
};
export let QL = QP.high;
export function setQL(q) { QL = q; }
