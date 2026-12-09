export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Axis-aligned box used as camera-blocking geometry. */
export interface Box {
  min: Vec3;
  max: Vec3;
}

/** Distance along a ray (unit `dir`) to the box, or null if it misses or is beyond `maxDist`. */
export function rayBoxDistance(origin: Vec3, dir: Vec3, box: Box, maxDist: number): number | null {
  let tMin = 0;
  let tMax = maxDist;
  for (const a of ["x", "y", "z"] as const) {
    if (Math.abs(dir[a]) < 1e-9) {
      if (origin[a] < box.min[a] || origin[a] > box.max[a]) return null;
    } else {
      let t1 = (box.min[a] - origin[a]) / dir[a];
      let t2 = (box.max[a] - origin[a]) / dir[a];
      if (t1 > t2) [t1, t2] = [t2, t1];
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return null;
    }
  }
  return tMin;
}

/** Grow a box by `r` on every side, so a camera with that radius treats it as a point hit. */
export function inflate(box: Box, r: number): Box {
  return {
    min: { x: box.min.x - r, y: box.min.y - r, z: box.min.z - r },
    max: { x: box.max.x + r, y: box.max.y + r, z: box.max.z + r },
  };
}

/**
 * Anything the camera must not pass through. Every kind of solid surface (walls, border, ground,
 * future shapes) implements this one interface.
 */
export interface Blocker {
  /** Distance along ray (unit `dir`) at which a camera of `radius` first touches this, or null if none within `maxDist`. */
  hit(origin: Vec3, dir: Vec3, maxDist: number, radius: number): number | null;
}

/** An axis-aligned box as a blocker. */
export function boxBlocker(box: Box): Blocker {
  return { hit: (origin, dir, maxDist, radius) => rayBoxDistance(origin, dir, inflate(box, radius), maxDist) };
}

/**
 * How far the camera may sit from `pivot` along unit direction `dir` (toward the camera)
 * without its near-plane clipping into any blocker.
 */
export function clampCameraDistance(
  pivot: Vec3,
  dir: Vec3,
  desired: number,
  blockers: readonly Blocker[],
  radius: number,
  minDistance = 0,
): number {
  let dist = desired;
  for (const b of blockers) {
    const hit = b.hit(pivot, dir, dist, radius);
    if (hit !== null) dist = Math.min(dist, hit);
  }
  return Math.max(Math.min(minDistance, desired), dist);
}
