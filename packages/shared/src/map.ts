import type { PickupType } from "./pickups";

/**
 * Map definitions as data. One MapDef drives both the shared simulation (ground height + wall
 * colliders) and the client meshes, so they can never disagree.
 *
 * Conventions: world is x/z on the ground plane, y is up. An `angle` is a direction in the x/z plane
 * measured from +x toward +z, i.e. direction (cos a, sin a).
 */

/**
 * An annulus of ground. Flat at `y`, or a walkable slope when `endY` is set: the height rises (or
 * falls) linearly from `y` at the inner radius to `endY` at the outer radius. Rings are listed from
 * the center outward.
 */
export interface RingDef {
  innerRadius: number;
  outerRadius: number;
  y: number;
  endY?: number;
}

/**
 * A ramp: a rectangle of walkable sloped ground. Its long axis points along `angle`; height rises
 * linearly from `lowY` at the start of the long axis to `highY` at the end.
 */
export interface RampDef {
  x: number;
  z: number;
  angle: number;
  length: number;
  width: number;
  lowY: number;
  highY: number;
}

/**
 * A gap cut into the bottom of a solid piece: from the ground up to `clearance` high, over
 * `halfWidth` either side of `center`. `center` is the distance along the piece's length from its
 * middle (walls, blocks) or an absolute angle in radians around the arc's circle (arcs); `halfWidth`
 * is always in world units (along the arc for arcs). Only a sliding body passes, and only while its
 * center is within `halfWidth` of `center` and its feet are under `clearance`; see `inOpening`.
 */
export interface OpeningDef {
  center: number;
  halfWidth: number;
  clearance: number;
}

/**
 * A ladder up the face of a piece with a walkable top. (`x`, `z`) is the point on the face the
 * ladder is centered on; `angle` is the direction the face looks (from the piece toward a player
 * standing at the foot); `width` is the rail-to-rail width. A climber goes from `baseY` to `topY`.
 */
export interface LadderDef {
  x: number;
  z: number;
  angle: number;
  width: number;
  baseY: number;
  topY: number;
}

/** Fields every solid piece (wall or cover) can carry. */
export interface SolidPieceDef {
  /**
   * Whether the top of the piece can be stood on. A body whose feet are at or above the top is not
   * blocked and lands on it; a body below it is blocked. Without it the piece blocks at any height.
   */
  walkableTop?: boolean;
  /** Gaps from the ground up to a clearance height. */
  openings?: OpeningDef[];
  /** A grapple never latches onto it, so it can't be used to climb the piece (the stadium's outer walls). */
  grappleProof?: boolean;
}

/** A solid wall: an oriented rectangle in plan view whose long axis points along `angle`. */
export interface WallDef extends SolidPieceDef {
  x: number;
  z: number;
  angle: number;
  halfLength: number;
  halfThickness: number;
  height: number;
}

/** A round pillar: a solid vertical cylinder. */
export interface PillarDef extends SolidPieceDef {
  kind: "pillar";
  x: number;
  z: number;
  radius: number;
  height: number;
}

/**
 * A curved wall: an arc of the circle (`cx`, `cz`, `radius`) from `startAngle` to `endAngle`
 * (counter-clockwise, span under a full turn), `halfThickness` to each side, with round ends.
 */
export interface ArcWallDef extends SolidPieceDef {
  kind: "arc";
  cx: number;
  cz: number;
  radius: number;
  startAngle: number;
  endAngle: number;
  halfThickness: number;
  height: number;
}

/** A block with rounded corners: an oriented rectangle whose long axis points along `angle`. */
export interface RoundedBlockDef extends SolidPieceDef {
  kind: "block";
  x: number;
  z: number;
  angle: number;
  halfX: number;
  halfZ: number;
  cornerRadius: number;
  height: number;
}

/** Round-shaped cover. Each is a "core" (point, arc curve or inner rectangle) inflated by a margin. */
export type CoverDef = PillarDef | ArcWallDef | RoundedBlockDef;

/**
 * A solid ring wall around the arena: the area from `innerRadius` outward is solid. Players are
 * pushed back inside (so they slide along it) and it is drawn as a low rounded wall.
 */
export interface BorderWallDef {
  innerRadius: number;
  thickness: number;
  height: number;
}

/** A point on the ground plane (plan view). */
export interface PlanPoint {
  x: number;
  z: number;
}

/** Where a player starts a round. */
export type SpawnPoint = PlanPoint;

/** An oriented rectangle's frame: `u` along `angle`, `v` across it, origin at the center. */
interface Frame {
  x: number;
  z: number;
  angle: number;
}

/** (x, z) in a frame's local (u, v) coordinates. */
function toFrame(f: Frame, x: number, z: number): { u: number; v: number } {
  const c = Math.cos(f.angle);
  const s = Math.sin(f.angle);
  const dx = x - f.x;
  const dz = z - f.z;
  return { u: dx * c + dz * s, v: -dx * s + dz * c };
}

/** A frame's local (u, v) back to world (x, z). */
function fromFrame(f: Frame, u: number, v: number): PlanPoint {
  const c = Math.cos(f.angle);
  const s = Math.sin(f.angle);
  return { x: f.x + u * c - v * s, z: f.z + u * s + v * c };
}

export interface MapDef {
  /** Registry id, e.g. "map1". */
  id: string;
  name: string;
  /** Round length the lobby falls back to when this map is picked. */
  defaultRoundSeconds: number;
  rings: RingDef[];
  ramps: RampDef[];
  walls: WallDef[];
  /** Round cover (pillars, curved walls, rounded blocks) on flat ground. */
  cover?: CoverDef[];
  /** Ladders up the walkable tops of cover pieces. Omit for none. */
  ladders?: LadderDef[];
  /** Radius of the arena boundary; the last ring ends here. */
  outerRadius: number;
  /** Ring wall at the boundary. Without one the boundary is still solid, just not drawn. */
  border?: BorderWallDef;
  /** Radius at which runners are spread around the outer ring. */
  runnerSpawnRadius: number;
  chaserSpawn: SpawnPoint;
  /** Where pickup pads go: rings of evenly spread pads, nudged off obstacles (see padSites). Omit for no pads. */
  padPlan?: PadRing[];
  /** Pads at exact spots (plan view), added before the plan's. For small hand-built rooms like the lobby. */
  padSpots?: (PlanPoint & { kind?: PickupType })[];
}

/** `count` pads spread evenly around a circle of `radius`, the first at angle `offset`. */
export interface PadRing {
  radius: number;
  count: number;
  offset: number;
}

/** Ground height at (x, z). Ramps take precedence over the ring they sit on. */
export function groundHeight(map: Pick<MapDef, "rings" | "ramps">, x: number, z: number): number {
  for (const r of map.ramps) {
    const dx = x - r.x;
    const dz = z - r.z;
    const c = Math.cos(r.angle);
    const s = Math.sin(r.angle);
    const along = dx * c + dz * s;
    const lateral = -dx * s + dz * c;
    if (Math.abs(along) <= r.length / 2 && Math.abs(lateral) <= r.width / 2) {
      return r.lowY + ((along + r.length / 2) / r.length) * (r.highY - r.lowY);
    }
  }
  const radius = Math.hypot(x, z);
  let found = map.rings[0]!;
  for (const ring of map.rings) {
    if (radius >= ring.innerRadius) found = ring;
  }
  if (found.endY === undefined) return found.y;
  const t = Math.min(1, Math.max(0, (radius - found.innerRadius) / (found.outerRadius - found.innerRadius)));
  return found.y + t * (found.endY - found.y);
}

/**
 * Push a circle (center x/z, radius) out of one wall. Returns the corrected center, or the input
 * if there is no overlap.
 */
export function pushOutOfWall(wall: WallDef, x: number, z: number, radius: number): PlanPoint {
  const { u, v } = toFrame(wall, x, z);
  const cu = Math.max(-wall.halfLength, Math.min(wall.halfLength, u));
  const cv = Math.max(-wall.halfThickness, Math.min(wall.halfThickness, v));
  const du = u - cu;
  const dv = v - cv;
  const dist = Math.hypot(du, dv);
  if (dist >= radius) return { x, z };
  let nu: number;
  let nv: number;
  if (dist > 1e-9) {
    nu = cu + (du / dist) * radius;
    nv = cv + (dv / dist) * radius;
  } else if (wall.halfThickness - Math.abs(v) <= wall.halfLength - Math.abs(u)) {
    // Center is inside the wall: leave through the nearest face.
    nu = u;
    nv = (v < 0 ? -1 : 1) * (wall.halfThickness + radius);
  } else {
    nu = (u < 0 ? -1 : 1) * (wall.halfLength + radius);
    nv = v;
  }
  return fromFrame(wall, nu, nv);
}

/** Nearest point of a cover piece's core to (x, z), and the margin the core is inflated by. */
function coverCore(c: CoverDef, x: number, z: number): { x: number; z: number; margin: number } {
  switch (c.kind) {
    case "pillar":
      return { x: c.x, z: c.z, margin: c.radius };
    case "arc": {
      const span = c.endAngle - c.startAngle;
      const a = Math.atan2(z - c.cz, x - c.cx);
      const rel = (((a - c.startAngle) % TAU) + TAU) % TAU;
      let at = a;
      if (rel > span) {
        // Past an end of the arc: the nearer end point.
        at = rel - span <= TAU - rel ? c.endAngle : c.startAngle;
      }
      return { x: c.cx + Math.cos(at) * c.radius, z: c.cz + Math.sin(at) * c.radius, margin: c.halfThickness };
    }
    case "block": {
      const local = toFrame(c, x, z);
      const hu = c.halfX - c.cornerRadius;
      const hv = c.halfZ - c.cornerRadius;
      const p = fromFrame(c, Math.max(-hu, Math.min(hu, local.u)), Math.max(-hv, Math.min(hv, local.v)));
      return { x: p.x, z: p.z, margin: c.cornerRadius };
    }
  }
}

/** Distance from (x, z) to the surface of a cover piece in plan view; negative inside it. */
export function distanceToCover(c: CoverDef, x: number, z: number): number {
  const core = coverCore(c, x, z);
  return Math.hypot(x - core.x, z - core.z) - core.margin;
}

/** A circle that contains the cover piece in plan view (for cheap rejection). */
export function coverBounds(c: CoverDef): { x: number; z: number; radius: number } {
  switch (c.kind) {
    case "pillar":
      return { x: c.x, z: c.z, radius: c.radius };
    case "arc": {
      const mid = (c.startAngle + c.endAngle) / 2;
      const half = 2 * c.radius * Math.sin((c.endAngle - c.startAngle) / 4);
      return { x: c.cx + Math.cos(mid) * c.radius, z: c.cz + Math.sin(mid) * c.radius, radius: half + c.halfThickness };
    }
    case "block":
      return { x: c.x, z: c.z, radius: Math.hypot(c.halfX, c.halfZ) };
  }
}

/**
 * Push a circle (center x/z, radius) out of one cover piece, so it slides along the surface.
 * Returns the corrected center, or the input if there is no overlap.
 */
export function pushOutOfCover(c: CoverDef, x: number, z: number, radius: number): PlanPoint {
  const core = coverCore(c, x, z);
  const need = core.margin + radius;
  const dx = x - core.x;
  const dz = z - core.z;
  const d = Math.hypot(dx, dz);
  if (d >= need) return { x, z };
  if (d > 1e-9) return { x: core.x + (dx / d) * need, z: core.z + (dz / d) * need };
  // Center is exactly on the core.
  if (c.kind === "block") {
    const { u, v } = toFrame(c, x, z);
    const hu = c.halfX + radius;
    const hv = c.halfZ + radius;
    const nu = hu - Math.abs(u) <= hv - Math.abs(v) ? (u < 0 ? -hu : hu) : u;
    const nv = nu === u ? (v < 0 ? -hv : hv) : v;
    return fromFrame(c, nu, nv);
  }
  return { x: core.x + need, z: core.z };
}

/**
 * Each cover piece with its bounding circle, computed once per map, so collision can skip pieces
 * that are nowhere near a body before doing the exact test.
 */
const coverIndexes = new WeakMap<MapDef, ReadonlyArray<{ piece: CoverDef; bounds: { x: number; z: number; radius: number }; top: number }>>();
function coverIndex(map: MapDef) {
  let index = coverIndexes.get(map);
  if (!index) {
    index = (map.cover ?? []).map((piece) => {
      const bounds = coverBounds(piece);
      return { piece, bounds, top: groundHeight(map, bounds.x, bounds.z) + piece.height };
    });
    coverIndexes.set(map, index);
  }
  return index;
}

/** How far below a top a body's feet may be and still count as standing on it. */
const TOP_TOLERANCE = 1e-4;

/**
 * Whether a piece with the given top blocks a body whose feet are at `feetY`. Without a walkable
 * top it always blocks; with one, only a body below the top is blocked. `feetY` undefined means
 * "any height" (always blocks).
 */
export function blocksAtHeight(top: number, walkableTop: boolean | undefined, feetY: number | undefined): boolean {
  return !walkableTop || feetY === undefined || feetY < top - TOP_TOLERANCE;
}

/** Top height of a wall: the ground at its center plus its height. */
export function wallTop(map: MapDef, wall: WallDef): number {
  return groundHeight(map, wall.x, wall.z) + wall.height;
}

/**
 * Position of (x, z) along a piece's length from `center` of an opening: world units for walls
 * and blocks, arc length for arcs.
 */
function offsetAlong(piece: WallDef | CoverDef, center: number, x: number, z: number): number {
  if (!("kind" in piece)) return toFrame(piece, x, z).u - center;
  if (piece.kind === "block") return toFrame(piece, x, z).u - center;
  if (piece.kind === "arc") {
    const d = Math.atan2(z - piece.cz, x - piece.cx) - center;
    return ((((d + Math.PI) % TAU) + TAU) % TAU - Math.PI) * piece.radius;
  }
  return Infinity;
}

/**
 * Whether a body at (x, z) with feet at `feetY` is lined up with an opening of `piece` (whose ground
 * is at `baseY`): its center is within the opening's half width and its feet are below the
 * opening's clearance. `feetY` omitted means "any height". Only a sliding body gets through.
 */
export function inOpening(piece: WallDef | CoverDef, baseY: number, x: number, z: number, feetY?: number): boolean {
  if (!piece.openings) return false;
  for (const o of piece.openings) {
    if (feetY !== undefined && feetY - baseY >= o.clearance) continue;
    if (Math.abs(offsetAlong(piece, o.center, x, z)) <= o.halfWidth) return true;
  }
  return false;
}

/**
 * Whether a body (circle at x/z, `radius`, feet at `feetY`) overlaps a piece of the map right where
 * it has an opening: the places a slide must not stop in.
 */
export function underOpening(map: MapDef, x: number, z: number, radius: number, feetY: number): boolean {
  for (const wall of map.walls) {
    if (!wall.openings) continue;
    const q = pushOutOfWall(wall, x, z, radius);
    if ((q.x !== x || q.z !== z) && inOpening(wall, wallTop(map, wall) - wall.height, x, z, feetY)) return true;
  }
  for (const { piece, bounds, top } of coverIndex(map)) {
    if (!piece.openings) continue;
    const reach = bounds.radius + radius;
    const dx = x - bounds.x;
    const dz = z - bounds.z;
    if (dx * dx + dz * dz >= reach * reach) continue;
    if (distanceToCover(piece, x, z) < radius && inOpening(piece, top - piece.height, x, z, feetY)) return true;
  }
  return false;
}

/**
 * Push a circle out of every wall of the map that blocks a body at `feetY` (any height if omitted).
 * A `sliding` body lined up with an opening passes through it.
 */
export function pushOutOfMapWalls(map: MapDef, x: number, z: number, radius: number, feetY?: number, sliding = false): PlanPoint {
  let p = { x, z };
  for (const wall of map.walls) {
    const top = wallTop(map, wall);
    if (!blocksAtHeight(top, wall.walkableTop, feetY)) continue;
    if (sliding && inOpening(wall, top - wall.height, p.x, p.z, feetY)) continue;
    p = pushOutOfWall(wall, p.x, p.z, radius);
  }
  return p;
}

/**
 * Height of what a body standing at (x, z) rests on: the terrain, or the walkable top of a wall or
 * cover piece whose footprint contains (x, z), whichever is higher.
 */
export function surfaceHeight(map: MapDef, x: number, z: number, feetY?: number): number {
  let y = groundHeight(map, x, z);
  // A body below a piece's top, lined up with one of its openings, is under the roof, not on it.
  const under = (piece: WallDef | CoverDef, top: number) =>
    feetY !== undefined && feetY < top - TOP_TOLERANCE && inOpening(piece, top - piece.height, x, z, feetY);
  for (const wall of map.walls) {
    if (!wall.walkableTop) continue;
    const { u, v } = toFrame(wall, x, z);
    const top = wallTop(map, wall);
    if (Math.abs(u) <= wall.halfLength && Math.abs(v) <= wall.halfThickness && !under(wall, top)) y = Math.max(y, top);
  }
  for (const { piece, bounds, top } of coverIndex(map)) {
    if (!piece.walkableTop || top <= y) continue;
    const dx = x - bounds.x;
    const dz = z - bounds.z;
    if (dx * dx + dz * dz > bounds.radius * bounds.radius) continue;
    if (distanceToCover(piece, x, z) < 0 && !under(piece, top)) y = top;
  }
  return y;
}

/**
 * Push a circle out of every piece of the map's cover it overlaps (only those that block a body at
 * `feetY`, or all of them if omitted); distant pieces cost one distance check. A `sliding` body
 * lined up with an opening passes through it.
 */
export function pushOutOfMapCover(map: MapDef, x: number, z: number, radius: number, feetY?: number, sliding = false): PlanPoint {
  let p = { x, z };
  for (const { piece, bounds, top } of coverIndex(map)) {
    if (!blocksAtHeight(top, piece.walkableTop, feetY)) continue;
    if (sliding && piece.openings && inOpening(piece, top - piece.height, p.x, p.z, feetY)) continue;
    const reach = bounds.radius + radius;
    const dx = p.x - bounds.x;
    const dz = p.z - bounds.z;
    if (dx * dx + dz * dz >= reach * reach) continue;
    p = pushOutOfCover(piece, p.x, p.z, radius);
  }
  return p;
}

/** Push a circle back inside the map's border wall (or the bare boundary if it has no wall). */
export function pushInsideBorder(map: MapDef, x: number, z: number, radius: number): PlanPoint {
  const limit = (map.border?.innerRadius ?? map.outerRadius) - radius;
  const r = Math.hypot(x, z);
  if (r <= limit) return { x, z };
  return { x: (x / r) * limit, z: (z / r) * limit };
}

/**
 * Highest ground under a circular body: the center and a ring of points on its edge. Used so a
 * body can't overlap a ledge even when only its edge reaches it.
 */
export function groundHeightUnderBody(map: MapDef, x: number, z: number, radius: number): number {
  let y = groundHeight(map, x, z);
  if (radius === 0) return y;
  for (const d of BODY_EDGE) y = Math.max(y, groundHeight(map, x + d.x * radius, z + d.z * radius));
  return y;
}

/** Unit directions to the points sampled around a body's edge. */
const BODY_EDGE: readonly PlanPoint[] = Array.from({ length: 24 }, (_, i) => {
  const a = (i / 24) * Math.PI * 2;
  return { x: Math.cos(a), z: Math.sin(a) };
});

/**
 * Nudge a circular body at height `y` away from ground higher than `y + maxStep` that its edge
 * reaches (a cliff or ramp flank it ended up beside, e.g. after dropping off a ramp's side).
 */
export function pushOffHighGround(map: MapDef, x: number, z: number, y: number, radius: number, maxStep: number): PlanPoint {
  let px = x;
  let pz = z;
  for (let pass = 0; pass < 4; pass++) {
    let sx = 0;
    let sz = 0;
    for (const d of BODY_EDGE) {
      if (groundHeight(map, px + d.x * radius, pz + d.z * radius) - y > maxStep) {
        sx += d.x;
        sz += d.z;
      }
    }
    const len = Math.hypot(sx, sz);
    if (len < 1e-9) break;
    px -= (sx / len) * 0.1;
    pz -= (sz / len) * 0.1;
  }
  return { x: px, z: pz };
}

/** Runner spawn `index` of `count`, spread evenly around the outer ring. */
export function runnerSpawn(map: MapDef, index: number, count: number): SpawnPoint {
  const a = (2 * Math.PI * index) / Math.max(1, count);
  return { x: Math.cos(a) * map.runnerSpawnRadius, z: Math.sin(a) * map.runnerSpawnRadius };
}

/** Spawn points for `count` runners (up to 8 supported on Map 1). */
export function runnerSpawns(map: MapDef, count: number): SpawnPoint[] {
  return Array.from({ length: count }, (_, i) => runnerSpawn(map, i, count));
}

const TAU = Math.PI * 2;

/** Openings are about 2 units wide at the bigger body size, and only a sliding body fits under the clearance. */
const OPENING_HALF_WIDTH = 1.25;
const OPENING_CLEARANCE = 1;

/**
 * A ladder up the face of a cover piece, on the side facing `towardAngle` (a direction in the x/z
 * plane): the side of a block nearest that direction, the radial side of an arc, the facing side of
 * a pillar. It runs from the ground at its foot to the piece's top.
 */
export function ladderOnCover(map: Pick<MapDef, "rings" | "ramps">, piece: CoverDef, towardAngle: number, width: number): LadderDef {
  const bounds = coverBounds(piece);
  let angles = [towardAngle];
  let inside: PlanPoint = { x: bounds.x, z: bounds.z };
  if (piece.kind === "block") {
    // The block's four face directions, nearest to `towardAngle` first.
    const off = (a: number) => Math.abs(Math.atan2(Math.sin(a - towardAngle), Math.cos(a - towardAngle)));
    angles = [0, 1, 2, 3].map((k) => piece.angle + (k * Math.PI) / 2).sort((a, b) => off(a) - off(b));
  } else if (piece.kind === "arc") {
    const mid = (piece.startAngle + piece.endAngle) / 2;
    inside = { x: piece.cx + Math.cos(mid) * piece.radius, z: piece.cz + Math.sin(mid) * piece.radius };
    // The side of the arc facing the way the radial normal points, closest to `towardAngle`.
    const radial = Math.atan2(Math.sin(mid), Math.cos(mid));
    angles = [Math.cos(radial - towardAngle) >= 0 ? radial : radial + Math.PI];
  }
  const baseOfPiece = groundHeight(map, bounds.x, bounds.z);
  const top = baseOfPiece + piece.height;
  let ladder: LadderDef | undefined;
  for (const angle of angles) {
    // March out from a point inside the piece along the face direction to its surface.
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    let lo = 0;
    let hi = bounds.radius + 3;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (distanceToCover(piece, inside.x + dx * mid, inside.z + dz * mid) < 0) lo = mid;
      else hi = mid;
    }
    const x = inside.x + dx * lo;
    const z = inside.z + dz * lo;
    ladder ??= { x, z, angle, width, baseY: groundHeight(map, x, z), topY: top };
    // A face whose middle is a slide-only opening would put the ladder across the gap: try the next face.
    if (!inOpening(piece, baseOfPiece, x, z)) return { x, z, angle, width, baseY: groundHeight(map, x, z), topY: top };
  }
  return ladder!;
}

/** Map 1: a symmetrical bowl. Center ring is lowest; four ramps up to each ring, offset 45° apart. */
function buildBowlMap(): MapDef {
  const ringEdges = [12, 20, 28];
  const heights = [0, 2.5, 5];
  const rings: RingDef[] = ringEdges.map((outer, i) => ({
    innerRadius: i === 0 ? 0 : ringEdges[i - 1]!,
    outerRadius: outer,
    y: heights[i]!,
  }));

  const rampLength = 7;
  const rampWidth = 5;
  const ramps: RampDef[] = [];
  // Each ramp ends exactly at a ring edge, sitting on the lower ring and meeting the higher one.
  for (let tier = 0; tier < 2; tier++) {
    const edge = ringEdges[tier]!;
    const centerRadius = edge - rampLength / 2;
    for (let k = 0; k < 4; k++) {
      const angle = (TAU * k) / 4 + (tier * TAU) / 8;
      ramps.push({
        x: Math.cos(angle) * centerRadius,
        z: Math.sin(angle) * centerRadius,
        angle,
        length: rampLength,
        width: rampWidth,
        lowY: heights[tier]!,
        highY: heights[tier + 1]!,
      });
    }
  }

  // Cover walls sit tangentially between ramps, on the mid and outer rings.
  const walls: WallDef[] = [];
  const wallSpecs = [
    { radius: 16, halfLength: 2.5 },
    { radius: 24, halfLength: 3 },
  ];
  for (const spec of wallSpecs) {
    for (let k = 0; k < 8; k++) {
      const polar = (TAU * (k + 0.5)) / 8;
      walls.push({
        x: Math.cos(polar) * spec.radius,
        z: Math.sin(polar) * spec.radius,
        angle: polar + Math.PI / 2,
        halfLength: spec.halfLength,
        halfThickness: 0.5,
        height: 2,
        walkableTop: true,
        // A slide-only gap in the middle of every other wall (four per ring, the two rings offset).
        ...((k + (spec.radius === 16 ? 0 : 1)) % 2 === 0 ? { openings: [{ center: 0, halfWidth: OPENING_HALF_WIDTH, clearance: OPENING_CLEARANCE }] } : {}),
      });
    }
  }

  return {
    id: "map1",
    name: "Map 1: the bowl",
    defaultRoundSeconds: 180,
    rings,
    ramps,
    walls,
    outerRadius: ringEdges[2]!,
    border: { innerRadius: ringEdges[2]!, thickness: 0.6, height: 1.2 },
    runnerSpawnRadius: 26.5,
    chaserSpawn: { x: 0, z: 0 },
    // Two pads on the middle ring and two on the outer, alternating around the bowl.
    padPlan: [
      { radius: 24, count: 2, offset: 0 },
      { radius: 16, count: 2, offset: Math.PI / 2 },
    ],
  };
}

export const MAP_1: MapDef = buildBowlMap();

/** Small deterministic random generator (mulberry32), so generated cover is identical everywhere. */
function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Map 2: a big terraced bowl, radius 120. Walkable slopes join three flat terraces (no ramps), a
 * 6-tall rounded wall closes the rim, and 75 pieces of cover are generated from a fixed seed
 * on concentric lines across the flat terraces, sparser toward the rim.
 */
function buildTerracedBowlMap(): MapDef {
  const rings: RingDef[] = [
    { innerRadius: 0, outerRadius: 35, y: 0 },
    { innerRadius: 35, outerRadius: 45, y: 0, endY: 4 },
    { innerRadius: 45, outerRadius: 75, y: 4 },
    { innerRadius: 75, outerRadius: 85, y: 4, endY: 8 },
    { innerRadius: 85, outerRadius: 120, y: 8 },
  ];

  // Cover lines: radius, piece count. Neighbouring lines are staggered by half a gap. Tuned so no
  // walkable point is more than 3 s of walking from cover (checked in maps.test.ts).
  const lines = [
    { radius: 18, count: 8 },
    { radius: 51, count: 12 },
    { radius: 69, count: 13 },
    { radius: 93, count: 17 },
    { radius: 111, count: 25 },
  ];
  const kinds = ["pillar", "arc", "block"] as const;
  /** Every 4th piece gets a ladder, on the side facing the arena center. */
  const LADDER_EVERY = 4;
  const LADDER_WIDTH = 1.4;
  const random = seededRandom(20261209);
  const cover: CoverDef[] = [];
  let n = 0;
  const seen = { arc: 0, block: 0 };
  lines.forEach((line, li) => {
    for (let k = 0; k < line.count; k++) {
      const polar = (TAU * (k + (li % 2 ? 0.5 : 0))) / line.count + (random() - 0.5) * 0.08;
      const r = line.radius + (random() - 0.5) * 3;
      const x = Math.cos(polar) * r;
      const z = Math.sin(polar) * r;
      const kind = kinds[n++ % kinds.length]!;
      // Every other arc, and every other block, gets a slide-only gap in its middle, so they are spread evenly.
      const gap = kind !== "pillar" && seen[kind]++ % 2 === 0 ? { openings: [{ center: kind === "arc" ? polar : 0, halfWidth: OPENING_HALF_WIDTH, clearance: OPENING_CLEARANCE }] } : {};
      if (kind === "pillar") {
        cover.push({ kind, x, z, radius: 1.3 + random() * 0.6, height: 4, walkableTop: true });
      } else if (kind === "arc") {
        const span = (7 + random() * 3) / r; // 7-10 units of wall
        cover.push({ kind, cx: 0, cz: 0, radius: r, startAngle: polar - span / 2, endAngle: polar + span / 2, halfThickness: 0.6, height: 3.5, walkableTop: true, ...gap });
      } else {
        cover.push({ kind, x, z, angle: random() * Math.PI, halfX: 2 + random(), halfZ: 1.5 + random() * 0.5, cornerRadius: 0.8, height: 3.5, walkableTop: true, ...gap });
      }
    }
  });

  return {
    id: "map2",
    name: "Map 2: the terraced bowl",
    defaultRoundSeconds: 300,
    rings,
    ramps: [],
    walls: [],
    cover,
    ladders: cover.flatMap((piece, i) => {
      if (i % LADDER_EVERY !== 0) return [];
      const at = coverBounds(piece);
      return [ladderOnCover({ rings, ramps: [] }, piece, Math.atan2(-at.z, -at.x), LADDER_WIDTH)];
    }),
    outerRadius: 120,
    border: { innerRadius: 120, thickness: 1.5, height: 6 },
    runnerSpawnRadius: 117.5,
    chaserSpawn: { x: 0, z: 0 },
    // 3 + 4 + 5 pads on the three flat terraces, staggered so the rings interleave.
    padPlan: [
      { radius: 27, count: 3, offset: 0 },
      { radius: 60, count: 4, offset: Math.PI / 4 },
      { radius: 100, count: 5, offset: Math.PI / 10 },
    ],
  };
}

export const MAP_2: MapDef = buildTerracedBowlMap();

/**
 * The lobby stadium's measurements (world units). The field runs along x, the long sides are at
 * z = +-`halfWidth`, the ends at x = +-`halfLength`. Everything is a plain block, so the stadium is
 * built from the same pieces as the round maps.
 */
export const STADIUM = {
  /** Half the overall length (x) and width (z): the stadium is 80 by 48, with about 19 units of floor behind each end zone. */
  halfLength: 40,
  halfWidth: 24,
  /** Half the length and width of the field, end zones included (40 by 20). */
  fieldHalfLength: 20,
  fieldHalfWidth: 10,
  /** Depth of each end zone, measured in from the field's ends. */
  endZoneDepth: 5,
  /**
   * Distance from the field's side to the first bleacher row: the running track. Wide enough that
   * the field's square corners sit inside the innermost lane line's curve (see trackCornerRadius).
   */
  trackWidth: 6,
  /**
   * Radius of the track's four outer corners; the lane lines inside are concentric curves, each one
   * track-lane narrower. It must stay above the track width plus the field corner's distance from
   * the curves' center, or the field corners would poke through the inner lane lines. The field
   * and end zones stay rectangles.
   */
  trackCornerRadius: 10,
  /** Bleacher rows per long side, filling the space between the track and the back wall; each `rowRise` higher than the one before. */
  rows: 5,
  rowRise: 0.9,
  /** Thickness of the back wall and end fences. */
  wallThickness: 1,
  /**
   * Height of the back walls and fences. Taller than the highest place to stand (the course's top
   * platform) plus a double jump (about 2.7) plus the orbit camera's reach above the player (about
   * 13), so nothing gets over or sees over. The walls can't be grappled, or a hang near the top
   * would beat this.
   */
  wallHeight: 28,
  /** Radius of the outer safety border: just outside the stadium's corners. */
  borderRadius: 48,
} as const;

/** Where the practice props stand: the middle of the floor behind the +x end zone (between the track and the fence). */
const PROPS_X = (STADIUM.fieldHalfLength + STADIUM.trackWidth + STADIUM.halfLength - STADIUM.wallThickness) / 2;

/** A flat wall piece of the stadium, `halfLength` along its `angle`, standing on the floor. */
function stadiumWall(x: number, z: number, angle: number, halfLength: number, halfThickness: number, height: number, walkableTop = false): WallDef {
  // The outer walls (the ones without a walkable top) can't be grappled: hanging near their top and
  // double jumping would lift the camera over them.
  return { x, z, angle, halfLength, halfThickness, height, ...(walkableTop ? { walkableTop } : { grappleProof: true }) };
}

/**
 * The course's partition: a tall wall across the whole width of the stadium with one slide-only
 * opening. A wall (not cover), so it can't be grappled and nothing can be walked or jumped over it.
 */
function buildCoursePartition(): WallDef {
  const c = COURSE;
  return {
    x: c.wallX, z: 0, angle: Math.PI / 2, halfLength: STADIUM.halfWidth - STADIUM.wallThickness, halfThickness: c.wallHalfThickness,
    height: c.wallHeight, grappleProof: true, openings: [{ center: c.openingZ, halfWidth: OPENING_HALF_WIDTH, clearance: OPENING_CLEARANCE }],
  };
}

function buildStadiumWalls(): WallDef[] {
  const s = STADIUM;
  const walls: WallDef[] = [];
  const stands = s.halfWidth - s.wallThickness;
  const first = s.fieldHalfWidth + s.trackWidth;
  const rowDepth = (stands - first) / s.rows;
  for (const side of [-1, 1]) {
    // Stepped rows you climb by jumping from one to the next. They stop at the end fences.
    for (let k = 0; k < s.rows; k++) {
      walls.push(stadiumWall(0, side * (first + rowDepth * (k + 0.5)), 0, s.halfLength - s.wallThickness, rowDepth / 2, s.rowRise * (k + 1), true));
    }
    // Tall back wall behind the top row.
    walls.push(stadiumWall(0, side * (s.halfWidth - s.wallThickness / 2), 0, s.halfLength, s.wallThickness / 2, s.wallHeight));
    // Tall fence closing each end.
    walls.push(stadiumWall(side * (s.halfLength - s.wallThickness / 2), 0, Math.PI / 2, s.halfWidth, s.wallThickness / 2, s.wallHeight));
  }
  return walls;
}

/** Goalposts: two solid uprights at each end of the field, with no walkable top. */
function buildGoalposts(): PillarDef[] {
  const posts: PillarDef[] = [];
  for (const end of [-1, 1]) {
    for (const side of [-1, 1]) {
      posts.push({ kind: "pillar", x: end * (STADIUM.fieldHalfLength + 0.5), z: side * 2.3, radius: 0.25, height: 5 });
    }
  }
  return posts;
}

/** Practice block standing behind the +x end zone, its long axis along z, at `z`. */
function lobbyBlock(z: number, extra: Partial<RoundedBlockDef> = {}): RoundedBlockDef {
  return { kind: "block", x: PROPS_X, z, angle: Math.PI / 2, halfX: 2.2, halfZ: 0.6, cornerRadius: 0.4, height: 2.5, walkableTop: true, ...extra };
}

const stadiumRings: RingDef[] = [{ innerRadius: 0, outerRadius: STADIUM.borderRadius, y: 0 }];

/**
 * The obstacle course (part 1) in the space behind the -x end zone. A tall partition wall closes the
 * space off from the floor except for one slide-only opening, so the way in is a slide. Behind it, a
 * block with a ladder leads up to a roof, a gap only a sprinting jump clears, and a step up to the
 * end platform (about 4 high). Every platform is at least 3 wide and too high to jump onto from the
 * floor or the bleachers, so each stage has to be passed.
 */
export const COURSE = {
  /** The partition wall's center x, thickness and height; it spans the whole width, back wall to back wall. */
  wallX: -30.5,
  wallHalfThickness: 0.6,
  wallHeight: 7,
  /** Where the slide opening is along the partition (z). */
  openingZ: -8,
  /** Platforms stand in the room behind the partition: x from `roomMinX` to `roomMaxX`, 3 wide along z. */
  roomMinX: -38,
  roomMaxX: -32,
  platformHalfZ: 1.5,
  /** Ladder block, the roof it leads to, the gap beyond it, and the end platform. */
  ladderBlockZ: -4,
  ladderBlockHeight: 3,
  gap: 5,
  endHeight: 4,
  /**
   * Part 2, continuing from the end platform: a ledge too tall for a single jump (a double jump
   * pad stands on the end platform), then a platform too tall even for a double jump (a grapple pad
   * stands on the ledge, and the platform's wall is right in front of it), where a glide pad stands.
   * From there a glide carries across the room to the top platform, `topZ` along the far side:
   * too far to jump, and it ends lower than it starts. All 3 deep like the rest.
   */
  ledgeHeight: 6.2,
  grappleHeight: 11,
  topHeight: 8,
  topZ: -11,
} as const;

const COURSE_END_Z = COURSE.ladderBlockZ + COURSE.platformHalfZ + COURSE.gap + 3 * COURSE.platformHalfZ;
/** The z of the centers of the part 1 end platform and the ledge and grapple platforms after it. */
export const COURSE_Z = {
  end: COURSE_END_Z,
  ledge: COURSE_END_Z + 2 * COURSE.platformHalfZ,
  grapple: COURSE_END_Z + 4 * COURSE.platformHalfZ,
} as const;
/** Where the course's pads stand (x): the middle of the room. */
const COURSE_PAD_X = (COURSE.roomMinX + COURSE.roomMaxX) / 2;
/** The course's pads: each holds one pickup, right before the stage that needs it. */
/** The finish button on the top platform: a round floor button in the middle of the room. */
export const COURSE_BUTTON = { x: COURSE_PAD_X, y: COURSE.topHeight, z: COURSE.topZ, radius: 1.1 } as const;
const COURSE_PADS: { x: number; z: number; kind: PickupType }[] = [
  { x: COURSE_PAD_X, z: COURSE_Z.end, kind: "doubleJump" },
  { x: COURSE_PAD_X, z: COURSE_Z.ledge, kind: "grapple" },
  { x: COURSE_PAD_X, z: COURSE_Z.grapple, kind: "glide" },
];

function courseBlock(zCenter: number, height: number, extra: Partial<RoundedBlockDef> = {}): RoundedBlockDef {
  const c = COURSE;
  return {
    kind: "block", x: (c.roomMinX + c.roomMaxX) / 2, z: zCenter, angle: 0, halfX: (c.roomMaxX - c.roomMinX) / 2, halfZ: c.platformHalfZ,
    cornerRadius: 0.4, height, walkableTop: true, ...extra,
  };
}

/** The course's platforms: the ladder block, the platform after the gap, the end platform, the ledge, the grapple platform and the top. */
function buildCourseCover(): CoverDef[] {
  const c = COURSE;
  const ladderEdge = c.ladderBlockZ + c.platformHalfZ;
  const afterGapZ = ladderEdge + c.gap + c.platformHalfZ;
  return [
    courseBlock(c.ladderBlockZ, c.ladderBlockHeight),
    courseBlock(afterGapZ, c.ladderBlockHeight),
    courseBlock(COURSE_Z.end, c.endHeight),
    courseBlock(COURSE_Z.ledge, c.ledgeHeight),
    courseBlock(COURSE_Z.grapple, c.grappleHeight),
    courseBlock(c.topZ, c.topHeight),
  ];
}

/** Practice props, goalposts and the obstacle course: a block with a slide-only opening, a block with a ladder, and the goalposts. */
const stadiumCover: CoverDef[] = [
  lobbyBlock(-6.5, { openings: [{ center: 0, halfWidth: OPENING_HALF_WIDTH, clearance: OPENING_CLEARANCE }] }),
  lobbyBlock(6.5),
  ...buildGoalposts(),
  ...buildCourseCover(),
];
const courseLadderBlock = stadiumCover.find((c) => c.kind === "block" && c.x < 0 && c.z === COURSE.ladderBlockZ)!;

/**
 * The lobby: a shrunken football stadium, about 80 by 40 units, where everyone stands whenever no
 * round is running (about 13 s to run from end to end). A flat field with a running track around
 * it, stepped bleachers on both long sides, tall walls and fences all round, and solid goalposts.
 * Behind the +x end zone stand practice props that follow the same rules as the maps: a slide
 * opening, a ladder to a roof, and a pad that cycles through every pickup type. Not a playable
 * round map, so it is not in MAPS. The circular border is only an outer safety limit.
 */
export const LOBBY_MAP: MapDef = {
  id: "lobby",
  name: "Lobby",
  defaultRoundSeconds: 0,
  rings: stadiumRings,
  ramps: [],
  walls: [...buildStadiumWalls(), buildCoursePartition()],
  cover: stadiumCover,
  ladders: [
    ladderOnCover({ rings: stadiumRings, ramps: [] }, stadiumCover[1]!, Math.PI, 1.4),
    ladderOnCover({ rings: stadiumRings, ramps: [] }, courseLadderBlock, -Math.PI / 2, 1.4),
  ],
  outerRadius: STADIUM.borderRadius,
  border: { innerRadius: STADIUM.borderRadius, thickness: 0.6, height: 1.2 },
  /** Players spawn on a small circle around midfield. */
  runnerSpawnRadius: 3,
  chaserSpawn: { x: 0, z: 0 },
  padSpots: [{ x: PROPS_X, z: 0 }, ...COURSE_PADS],
};

/** Where player `index` of `count` stands in the lobby: around midfield. */
export function lobbySpawn(index: number, count: number): SpawnPoint {
  return runnerSpawn(LOBBY_MAP, index, count);
}

/** Every playable map by id. A new map becomes pickable by adding it here. */
export const MAPS: Readonly<Record<string, MapDef>> = { [MAP_1.id]: MAP_1, [MAP_2.id]: MAP_2 };
export const DEFAULT_MAP_ID = MAP_1.id;

/** The map for an id; unknown ids fall back to the default map. */
export function getMap(id: string, maps: Readonly<Record<string, MapDef>> = MAPS): MapDef {
  return maps[id] ?? maps[DEFAULT_MAP_ID] ?? MAP_1;
}

export const isMapId = (id: unknown, maps: Readonly<Record<string, MapDef>> = MAPS): id is string =>
  typeof id === "string" && Object.prototype.hasOwnProperty.call(maps, id);
