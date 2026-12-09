import { MAP_1, groundHeight, pushOutOfWall, type MapDef, type SpawnPoint } from "./map";

/** Server tick rate in Hz. Simulation always advances in steps of TICK_DT. */
export const TICK_RATE = 30;
export const TICK_DT = 1 / TICK_RATE;

/** Base run speed in world units per second. */
export const MOVE_SPEED = 6;

/** Collision radius of a player in plan view. */
export const PLAYER_RADIUS = 0.5;

/** Highest ledge a player can walk up in one tick. Taller ledges (ring edges, ramp flanks) block. */
export const MAX_STEP_UP = 0.5;

/** One tick of player input. Axes are in -1..1; x is right, z is toward the camera/back. */
export interface PlayerInput {
  moveX: number;
  moveZ: number;
}

/** Player feet position. `y` follows the ground height under the player. */
export interface PlayerState {
  x: number;
  y: number;
  z: number;
}

export const NO_INPUT: PlayerInput = { moveX: 0, moveZ: 0 };

/** A player standing on the ground at a spawn point. */
export function spawnState(p: SpawnPoint, map: MapDef = MAP_1): PlayerState {
  return { x: p.x, y: groundHeight(map, p.x, p.z), z: p.z };
}

/** Clamp an untrusted input so diagonal movement is not faster and axes stay in range. */
export function sanitizeInput(input: Partial<PlayerInput> | undefined): PlayerInput {
  let x = Number(input?.moveX);
  let z = Number(input?.moveZ);
  if (!Number.isFinite(x)) x = 0;
  if (!Number.isFinite(z)) z = 0;
  const len = Math.hypot(x, z);
  if (len > 1) {
    x /= len;
    z /= len;
  }
  return { moveX: x, moveZ: z };
}

/** Keep a position inside the arena boundary and out of walls. */
function resolve(map: MapDef, x: number, z: number): SpawnPoint {
  let p = { x, z };
  for (let pass = 0; pass < 2; pass++) {
    for (const wall of map.walls) p = pushOutOfWall(wall, p.x, p.z, PLAYER_RADIUS);
  }
  const limit = map.outerRadius - PLAYER_RADIUS;
  const r = Math.hypot(p.x, p.z);
  if (r > limit) p = { x: (p.x / r) * limit, z: (p.z / r) * limit };
  return p;
}

/**
 * Advance one player by `dt` seconds on `map`. Pure: returns a new state.
 * Walls and the boundary push the player out (so they slide along them); ledges higher than
 * MAX_STEP_UP block the move on the blocked axis only.
 */
export function stepPlayer(
  state: PlayerState,
  input: PlayerInput,
  dt: number = TICK_DT,
  map: MapDef = MAP_1,
): PlayerState {
  const i = sanitizeInput(input);
  const dx = i.moveX * MOVE_SPEED * dt;
  const dz = i.moveZ * MOVE_SPEED * dt;

  const attempt = (mx: number, mz: number): PlayerState | null => {
    const p = resolve(map, state.x + mx, state.z + mz);
    const y = groundHeight(map, p.x, p.z);
    return y - state.y > MAX_STEP_UP ? null : { x: p.x, y, z: p.z };
  };

  const moved = attempt(dx, dz) ?? attempt(dx, 0) ?? attempt(0, dz);
  if (moved) return moved;
  // Fully blocked: stay put, but still resolve any existing overlap.
  const p = resolve(map, state.x, state.z);
  return { x: p.x, y: state.y, z: p.z };
}
