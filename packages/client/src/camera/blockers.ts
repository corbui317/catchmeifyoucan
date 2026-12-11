import { coverBounds, distanceToCover, groundHeight, groundHeightUnderBody, ladderNormal, type CoverDef, type LadderDef, type MapDef, type WallDef } from "@catchme/shared";
import { boxBlocker, type Blocker, type Vec3 } from "./collision";

/** A wall as its true oriented box: the ray is moved into the wall's frame, so rotation costs nothing. */
export function wallBlocker(wall: WallDef, baseY: number): Blocker {
  const c = Math.cos(wall.angle);
  const s = Math.sin(wall.angle);
  const toLocal = (p: Vec3, isPoint: boolean): Vec3 => {
    const dx = isPoint ? p.x - wall.x : p.x;
    const dz = isPoint ? p.z - wall.z : p.z;
    return { x: dx * c + dz * s, y: p.y, z: -dx * s + dz * c };
  };
  const box = boxBlocker({
    min: { x: -wall.halfLength, y: baseY - 1, z: -wall.halfThickness },
    max: { x: wall.halfLength, y: baseY + wall.height, z: wall.halfThickness },
  });
  return { hit: (origin, dir, maxDist, radius) => box.hit(toLocal(origin, true), toLocal(dir, false), maxDist, radius) };
}

/**
 * The arena boundary as an unbounded vertical cylinder wall: the camera stays inside it however high
 * it climbs, so it never looks out past the edge of the map.
 */
export function borderBlocker(innerRadius: number): Blocker {
  return {
    hit(origin, dir, maxDist, radius) {
      const limit = innerRadius - radius;
      const a = dir.x * dir.x + dir.z * dir.z;
      const c = origin.x * origin.x + origin.z * origin.z - limit * limit;
      if (c >= 0) return 0;
      if (a < 1e-9) return null;
      const b = origin.x * dir.x + origin.z * dir.z;
      const t = (-b + Math.sqrt(b * b - a * c)) / a;
      return t <= maxDist ? t : null;
    },
  };
}

/**
 * Distance along a ray to the first point where `blocked` turns true: stepped every `step` up to
 * `maxDist`, then refined by bisection. 0 if blocked at the start, null if never blocked.
 */
function march(blocked: (t: number) => boolean, maxDist: number, step: number): number | null {
  if (blocked(0)) return 0;
  let prev = 0;
  for (let t = step; ; t += step) {
    const cur = Math.min(t, maxDist);
    if (blocked(cur)) {
      let lo = prev;
      let hi = cur;
      for (let i = 0; i < 8; i++) {
        const mid = (lo + hi) / 2;
        if (blocked(mid)) hi = mid;
        else lo = mid;
      }
      return lo;
    }
    if (cur >= maxDist) return null;
    prev = cur;
  }
}

const GROUND_STEP = 0.2;

/**
 * Ground, ring cliffs, ramp sides and slopes in one: everything `groundHeight` describes. The ray is
 * marched until the camera sphere dips under the terrain beneath it, then refined by bisection.
 */
export function groundBlocker(map: MapDef): Blocker {
  return {
    hit(origin, dir, maxDist, radius) {
      const under = (t: number) =>
        origin.y + dir.y * t - radius < groundHeightUnderBody(map, origin.x + dir.x * t, origin.z + dir.z * t, radius);
      return march(under, maxDist, GROUND_STEP);
    },
  };
}

const COVER_STEP = 0.2;

/**
 * A round-shaped cover piece (pillar, curved wall, rounded block) standing from `baseY` up `height`.
 * The ray is marched until the camera sphere touches the piece's plan-view surface while overlapping
 * its height, then refined by bisection. Pieces the ray can't come near are skipped outright.
 */
export function coverBlocker(piece: CoverDef, baseY: number): Blocker {
  const bounds = coverBounds(piece);
  const top = baseY + piece.height;
  return {
    hit(origin, dir, maxDist, radius) {
      // Closest approach of the ray segment to the bounding circle, in plan view.
      const ox = bounds.x - origin.x;
      const oz = bounds.z - origin.z;
      const flat = Math.hypot(dir.x, dir.z);
      const along = flat < 1e-9 ? 0 : Math.max(0, Math.min(maxDist, (ox * dir.x + oz * dir.z) / (flat * flat)));
      if (Math.hypot(ox - dir.x * along, oz - dir.z * along) > bounds.radius + radius) return null;

      const inside = (t: number) => {
        const y = origin.y + dir.y * t;
        return y - radius < top && y + radius > baseY - 1 && distanceToCover(piece, origin.x + dir.x * t, origin.z + dir.z * t) < radius;
      };
      return march(inside, maxDist, COVER_STEP);
    },
  };
}

/** A ladder as a thin slab against its piece's face, so the camera can't sit inside the rungs. */
export function ladderBlocker(l: LadderDef): Blocker {
  const n = ladderNormal(l);
  const half = 0.12;
  return wallBlocker(
    { x: l.x + n.x * half, z: l.z + n.z * half, angle: l.angle + Math.PI / 2, halfLength: l.width / 2 + 0.1, halfThickness: half, height: l.topY - l.baseY },
    l.baseY,
  );
}

/** Every camera blocker of a map, built purely from its data. */
export function mapBlockers(map: MapDef): Blocker[] {
  const blockers: Blocker[] = [groundBlocker(map), borderBlocker(map.border?.innerRadius ?? map.outerRadius)];
  for (const w of map.walls) blockers.push(wallBlocker(w, groundHeight(map, w.x, w.z)));
  for (const c of map.cover ?? []) {
    const at = coverBounds(c);
    blockers.push(coverBlocker(c, groundHeight(map, at.x, at.z)));
  }
  for (const l of map.ladders ?? []) blockers.push(ladderBlocker(l));
  return blockers;
}
