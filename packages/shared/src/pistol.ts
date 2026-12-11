import { TUNING } from "./config";
import { groundHeight, pushInsideBorder, pushOutOfMapCover, pushOutOfMapWalls, type MapDef } from "./map";
import { PLAYER_RADIUS, type PlayerInput } from "./sim";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Where a shot starts and which way it goes (a unit vector). */
export interface ShotRay {
  origin: Vec3;
  dir: Vec3;
}

/** The point `t` units along a ray. */
export function pointAlong(ray: ShotRay, t: number): Vec3 {
  return { x: ray.origin.x + ray.dir.x * t, y: ray.origin.y + ray.dir.y * t, z: ray.origin.z + ray.dir.z * t };
}

/**
 * The ray of a shot by a player standing at `feet` facing (`faceX`, `faceZ`). It starts at the camera
 * pivot above the feet, which the crosshair ray passes through, and follows the input's aim. With no
 * aim it goes level along the facing from mid-body height, so it can hit someone on the same ground
 * (the camera pivot is above the top of the body).
 */
export function shotRay(feet: Vec3, face: { faceX: number; faceZ: number }, input: Pick<PlayerInput, "aimX" | "aimY" | "aimZ">): ShotRay {
  if (Math.hypot(input.aimX, input.aimY, input.aimZ) > 1e-6) {
    return { origin: { x: feet.x, y: feet.y + TUNING.aimOriginHeight, z: feet.z }, dir: { x: input.aimX, y: input.aimY, z: input.aimZ } };
  }
  const len = Math.hypot(face.faceX, face.faceZ) || 1;
  return { origin: { x: feet.x, y: feet.y + TUNING.pistolHitHeight / 2, z: feet.z }, dir: { x: face.faceX / len, y: 0, z: face.faceZ / len } };
}

/**
 * Distance along the ray at which it first enters a player's body (an upright cylinder of the collision
 * radius standing on `feet`), or undefined if it misses or the entry is beyond `range`.
 */
export function rayHitsPlayer(ray: ShotRay, feet: Vec3, range: number = TUNING.pistolRange): number | undefined {
  const { origin: o, dir: d } = ray;
  let lo = 0;
  let hi = range;
  // Sideways: where the ray is inside the circle around the body.
  const a = d.x * d.x + d.z * d.z;
  const fx = o.x - feet.x;
  const fz = o.z - feet.z;
  const c = fx * fx + fz * fz - PLAYER_RADIUS * PLAYER_RADIUS;
  if (a < 1e-9) {
    if (c > 0) return undefined;
  } else {
    const b = fx * d.x + fz * d.z;
    const disc = b * b - a * c;
    if (disc < 0) return undefined;
    const root = Math.sqrt(disc);
    lo = Math.max(lo, (-b - root) / a);
    hi = Math.min(hi, (-b + root) / a);
  }
  // Vertically: where the ray is between the feet and the top of the body.
  const bottom = feet.y;
  const top = feet.y + TUNING.pistolHitHeight;
  if (Math.abs(d.y) < 1e-9) {
    if (o.y < bottom || o.y > top) return undefined;
  } else {
    const t1 = (bottom - o.y) / d.y;
    const t2 = (top - o.y) / d.y;
    lo = Math.max(lo, Math.min(t1, t2));
    hi = Math.min(hi, Math.max(t1, t2));
  }
  return lo <= hi ? lo : undefined;
}

/** What a point is inside, if anything: terrain, a wall or cover piece, or the map border. */
export type SolidKind = "ground" | "piece" | "border";

function solidKindAt(map: MapDef, p: Vec3): SolidKind | undefined {
  if (groundHeight(map, p.x, p.z) > p.y) return "ground";
  const r = 0.05;
  const walls = pushOutOfMapWalls(map, p.x, p.z, r, p.y);
  if (walls.x !== p.x || walls.z !== p.z) return "piece";
  const cover = pushOutOfMapCover(map, p.x, p.z, r, p.y);
  if (cover.x !== p.x || cover.z !== p.z) return "piece";
  const inside = pushInsideBorder(map, p.x, p.z, r);
  return inside.x !== p.x || inside.z !== p.z ? "border" : undefined;
}

/**
 * The first point along the ray inside the map's solid pieces: its distance, what it is inside, and
 * (refined by bisection) the last clear distance before it. Undefined if clear up to `range`.
 */
export function firstSolid(map: MapDef, ray: ShotRay, range: number = TUNING.pistolRange, step = 0.4): { t: number; kind: SolidKind; clearT: number } | undefined {
  const at = (t: number) => pointAlong(ray, t);
  for (let t = 0; t <= range + 1e-9; t += step) {
    const kind = solidKindAt(map, at(t));
    if (!kind) continue;
    let lo = Math.max(0, t - step);
    let hi = t;
    for (let n = 0; n < 8; n++) {
      const mid = (lo + hi) / 2;
      if (solidKindAt(map, at(mid))) hi = mid;
      else lo = mid;
    }
    return { t, kind, clearT: lo };
  }
  return undefined;
}

/**
 * Distance along the ray to the first point inside the map's solid pieces, or Infinity if clear up to
 * `range`. Stepped, so a sliver thinner than the step can be missed.
 */
export function shotBlockedAt(map: MapDef, ray: ShotRay, range: number = TUNING.pistolRange, step = 0.4): number {
  return firstSolid(map, ray, range, step)?.t ?? Infinity;
}
