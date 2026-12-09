/**
 * Map definitions as data. One MapDef drives both the shared simulation (ground height + wall
 * colliders) and the client meshes, so they can never disagree.
 *
 * Conventions: world is x/z on the ground plane, y is up. An `angle` is a direction in the x/z plane
 * measured from +x toward +z, i.e. direction (cos a, sin a).
 */

/** A flat annulus at constant height. Rings are listed from the center outward. */
export interface RingDef {
  innerRadius: number;
  outerRadius: number;
  y: number;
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

/** A solid wall: an oriented rectangle in plan view whose long axis points along `angle`. */
export interface WallDef {
  x: number;
  z: number;
  angle: number;
  halfLength: number;
  halfThickness: number;
  height: number;
}

/**
 * A solid ring wall around the arena: the area from `innerRadius` outward is solid. Players are
 * pushed back inside (so they slide along it) and it is drawn as a low rounded wall.
 */
export interface BorderWallDef {
  innerRadius: number;
  thickness: number;
  height: number;
}

export interface SpawnPoint {
  x: number;
  z: number;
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
  /** Radius of the arena boundary; the last ring ends here. */
  outerRadius: number;
  /** Ring wall at the boundary. Without one the boundary is still solid, just not drawn. */
  border?: BorderWallDef;
  /** Radius at which runners are spread around the outer ring. */
  runnerSpawnRadius: number;
  chaserSpawn: SpawnPoint;
}

/** Ground height at (x, z). Ramps take precedence over the ring they sit on. */
export function groundHeight(map: MapDef, x: number, z: number): number {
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
  let y = map.rings[0]!.y;
  for (const ring of map.rings) {
    if (radius >= ring.innerRadius) y = ring.y;
  }
  return y;
}

/**
 * Push a circle (center x/z, radius) out of one wall. Returns the corrected center, or the input
 * if there is no overlap.
 */
export function pushOutOfWall(wall: WallDef, x: number, z: number, radius: number): SpawnPoint {
  const c = Math.cos(wall.angle);
  const s = Math.sin(wall.angle);
  const dx = x - wall.x;
  const dz = z - wall.z;
  const u = dx * c + dz * s;
  const v = -dx * s + dz * c;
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
  return { x: wall.x + nu * c - nv * s, z: wall.z + nu * s + nv * c };
}

/** Push a circle back inside the map's border wall (or the bare boundary if it has no wall). */
export function pushInsideBorder(map: MapDef, x: number, z: number, radius: number): SpawnPoint {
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
  for (let i = 0; i < BODY_SAMPLES; i++) {
    const a = (i / BODY_SAMPLES) * Math.PI * 2;
    y = Math.max(y, groundHeight(map, x + Math.cos(a) * radius, z + Math.sin(a) * radius));
  }
  return y;
}

const BODY_SAMPLES = 24;

/**
 * Nudge a circular body at height `y` away from ground higher than `y + maxStep` that its edge
 * reaches (a cliff or ramp flank it ended up beside, e.g. after dropping off a ramp's side).
 */
export function pushOffHighGround(map: MapDef, x: number, z: number, y: number, radius: number, maxStep: number): SpawnPoint {
  let px = x;
  let pz = z;
  for (let pass = 0; pass < 4; pass++) {
    let sx = 0;
    let sz = 0;
    for (let i = 0; i < BODY_SAMPLES; i++) {
      const a = (i / BODY_SAMPLES) * Math.PI * 2;
      const cx = Math.cos(a);
      const cz = Math.sin(a);
      if (groundHeight(map, px + cx * radius, pz + cz * radius) - y > maxStep) {
        sx += cx;
        sz += cz;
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
  };
}

export const MAP_1: MapDef = buildBowlMap();

/** Every playable map by id. A new map becomes pickable by adding it here. */
export const MAPS: Readonly<Record<string, MapDef>> = { [MAP_1.id]: MAP_1 };
export const DEFAULT_MAP_ID = MAP_1.id;

/** The map for an id; unknown ids fall back to the default map. */
export function getMap(id: string, maps: Readonly<Record<string, MapDef>> = MAPS): MapDef {
  return maps[id] ?? maps[DEFAULT_MAP_ID] ?? MAP_1;
}

export const isMapId = (id: unknown, maps: Readonly<Record<string, MapDef>> = MAPS): id is string =>
  typeof id === "string" && Object.prototype.hasOwnProperty.call(maps, id);
