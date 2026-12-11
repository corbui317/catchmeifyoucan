import type { LadderDef, MapDef, PlanPoint } from "./map";

/** Outward unit normal of a ladder's face (from the piece toward the player). */
export function ladderNormal(l: LadderDef): PlanPoint {
  return { x: Math.cos(l.angle), z: Math.sin(l.angle) };
}

/** Where a climber's center sits on a ladder: just clear of the face. */
export function ladderStandPoint(l: LadderDef, radius: number): PlanPoint {
  const n = ladderNormal(l);
  return { x: l.x + n.x * radius, z: l.z + n.z * radius };
}

/** Where a climber's center lands on the roof after the top: a little inside the piece. */
export function ladderRoofPoint(l: LadderDef, inset: number): PlanPoint {
  const n = ladderNormal(l);
  return { x: l.x - n.x * inset, z: l.z - n.z * inset };
}

/** How far past a body's radius from the face it may be and still grab, and how far behind. */
const GRAB_REACH = 0.4;
/** How much of the move input must point into the face to grab. */
const GRAB_PUSH = 0.3;
/** How far under its top a ladder can still be grabbed. */
const GRAB_TOP_MARGIN = 0.3;
/** How far under its base a ladder can still be grabbed (feet on the terrace below). */
const GRAB_BASE_MARGIN = 0.5;
/** How far outside the rails (sideways) a body may be and still grab. */
const GRAB_SIDE_MARGIN = 0.2;

/**
 * Index of the ladder a body at (x, y, z) grabs by walking into its face with move input
 * (`moveX`, `moveZ`), or -1. Needs the body next to the face, inside its width and height, and
 * pushing toward it.
 */
export function findGrabbableLadder(map: MapDef, x: number, y: number, z: number, moveX: number, moveZ: number, radius: number): number {
  const ladders = map.ladders;
  if (!ladders) return -1;
  for (let i = 0; i < ladders.length; i++) {
    const l = ladders[i]!;
    if (y < l.baseY - GRAB_BASE_MARGIN || y > l.topY - GRAB_TOP_MARGIN) continue;
    const n = ladderNormal(l);
    const rx = x - l.x;
    const rz = z - l.z;
    const out = rx * n.x + rz * n.z;
    const side = -rx * n.z + rz * n.x;
    if (out < 0 || out > radius + GRAB_REACH || Math.abs(side) > l.width / 2 + GRAB_SIDE_MARGIN) continue;
    if (-(moveX * n.x + moveZ * n.z) < GRAB_PUSH) continue;
    return i;
  }
  return -1;
}
