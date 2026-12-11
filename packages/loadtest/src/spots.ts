import type { MapDef } from "@catchme/shared";

export interface Spot {
  x: number;
  z: number;
}

/** The map places bots head for: slide-only openings, and pieces with a walkable top to grapple. */
export interface MapSpots {
  openings: Spot[];
  /** Centers of walls and cover whose top can be stood on: grapple targets. */
  roofs: Spot[];
}

/** Where on the map the openings and grappleable roofs are, in world coordinates. */
export function mapSpots(map: MapDef): MapSpots {
  const openings: Spot[] = [];
  const roofs: Spot[] = [];
  for (const w of map.walls) {
    if (w.walkableTop) roofs.push({ x: w.x, z: w.z });
    for (const o of w.openings ?? []) openings.push({ x: w.x + Math.cos(w.angle) * o.center, z: w.z + Math.sin(w.angle) * o.center });
  }
  for (const c of map.cover ?? []) {
    if (c.kind === "arc") {
      const mid = (c.startAngle + c.endAngle) / 2;
      if (c.walkableTop) roofs.push({ x: c.cx + Math.cos(mid) * c.radius, z: c.cz + Math.sin(mid) * c.radius });
      for (const o of c.openings ?? []) openings.push({ x: c.cx + Math.cos(o.center) * c.radius, z: c.cz + Math.sin(o.center) * c.radius });
    } else {
      if (c.walkableTop) roofs.push({ x: c.x, z: c.z });
      if (c.kind === "block") for (const o of c.openings ?? []) openings.push({ x: c.x + Math.cos(c.angle) * o.center, z: c.z + Math.sin(c.angle) * o.center });
    }
  }
  return { openings, roofs };
}
