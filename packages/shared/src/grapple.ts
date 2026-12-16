import { TUNING } from "./config";
import { groundHeight, pushOutOfWall, surfaceHeight, type MapDef } from "./map";
import { firstSolid, pointAlong, type ShotRay, type Vec3 } from "./pistol";
import { PLAYER_RADIUS } from "./sim";

/** Where a grapple latched and where it pulls the shooter's feet to. */
export interface GrappleHit {
  /** The surface point the line ends at. */
  hit: Vec3;
  /** Where the feet end up: on the roof if the aim was near a top, else beside the surface. */
  land: Vec3;
  /** Whether the landing is on a roof. */
  roof: boolean;
}

/** Whether a body of the player's size fits standing on a roof of height `top` centered at (x, z). */
function roofFits(map: MapDef, x: number, z: number, top: number): boolean {
  const r = PLAYER_RADIUS * 0.9;
  return [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].every(([dx, dz]) => Math.abs(surfaceHeight(map, x + dx!, z + dz!) - top) < 1e-6);
}

/**
 * Whether a point lies in a wall that a grapple can't latch onto. A wall without a walkable top
 * blocks at any height (see `blocksAtHeight`), so the check ignores the point's height too: the
 * shorter course partition must not be latched onto above its drawn top.
 */
function inGrappleProofWall(map: MapDef, p: Vec3): boolean {
  return map.walls.some((w) => {
    if (!w.grappleProof) return false;
    const out = pushOutOfWall(w, p.x, p.z, 0.05);
    return out.x !== p.x || out.z !== p.z;
  });
}

/**
 * Where a grapple fired along `ray` latches, or undefined when it misses. It only latches onto a wall,
 * cover piece or roof within range (never terrain, the border, players or a `grappleProof` wall). Aiming within
 * `grappleRoofReach` below a walkable top lands the player on that top, well inside its edge.
 */
export function grappleTarget(map: MapDef, ray: ShotRay, range: number = TUNING.grappleRange): GrappleHit | undefined {
  const found = firstSolid(map, ray, range);
  if (!found || found.kind !== "piece" || found.t > range) return undefined;
  if (inGrappleProofWall(map, pointAlong(ray, found.t))) return undefined;
  const e = pointAlong(ray, found.clearT);
  const hlen = Math.hypot(ray.dir.x, ray.dir.z);
  const hx = hlen > 1e-6 ? ray.dir.x / hlen : 0;
  const hz = hlen > 1e-6 ? ray.dir.z / hlen : 0;
  // Roof: step inward from the entry point until a whole body fits on a top that is near enough above.
  for (let k = 0; k <= 4 && hlen > 1e-6; k += 0.25) {
    const x = e.x + hx * k;
    const z = e.z + hz * k;
    const top = surfaceHeight(map, x, z);
    if (top > groundHeight(map, x, z) + 0.5 && e.y >= top - TUNING.grappleRoofReach && e.y <= top + 0.5 && roofFits(map, x, z, top)) {
      return { hit: e, land: { x, y: top, z }, roof: true };
    }
  }
  // Otherwise hang beside the surface at the height of the hit, then fall.
  const back = PLAYER_RADIUS + 0.1;
  const x = e.x - hx * back;
  const z = e.z - hz * back;
  return { hit: e, land: { x, y: Math.max(e.y - TUNING.aimOriginHeight, surfaceHeight(map, x, z)), z }, roof: false };
}

/** Seconds a pull to `land` may last: its travel time plus a little slack. */
export function grappleSeconds(from: Vec3, land: Vec3): number {
  return Math.hypot(land.x - from.x, land.y - from.y, land.z - from.z) / TUNING.grappleSpeed + 0.25;
}
