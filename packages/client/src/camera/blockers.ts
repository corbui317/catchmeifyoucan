import { groundHeightUnderBody, type MapDef, type WallDef } from "@catchme/shared";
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
      if (under(0)) return 0;
      let prev = 0;
      for (let t = GROUND_STEP; ; t += GROUND_STEP) {
        const cur = Math.min(t, maxDist);
        if (under(cur)) {
          let lo = prev;
          let hi = cur;
          for (let i = 0; i < 8; i++) {
            const mid = (lo + hi) / 2;
            if (under(mid)) hi = mid;
            else lo = mid;
          }
          return lo;
        }
        if (cur >= maxDist) return null;
        prev = cur;
      }
    },
  };
}

/** Every camera blocker of a map, built purely from its data. */
export function mapBlockers(map: MapDef): Blocker[] {
  const blockers: Blocker[] = [groundBlocker(map), borderBlocker(map.border?.innerRadius ?? map.outerRadius)];
  for (const w of map.walls) blockers.push(wallBlocker(w, groundHeightUnderBody(map, w.x, w.z, 0)));
  return blockers;
}
