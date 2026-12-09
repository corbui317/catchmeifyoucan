/** Server tick rate in Hz. Simulation always advances in steps of TICK_DT. */
export const TICK_RATE = 30;
export const TICK_DT = 1 / TICK_RATE;

/** Base run speed in world units per second. */
export const MOVE_SPEED = 6;

/** Half the side length of the (temporary) square play area. */
export const ARENA_HALF_SIZE = 20;

/** One tick of player input. Axes are in -1..1; x is right, z is toward the camera/back. */
export interface PlayerInput {
  moveX: number;
  moveZ: number;
}

export interface PlayerState {
  x: number;
  z: number;
}

export const NO_INPUT: PlayerInput = { moveX: 0, moveZ: 0 };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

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

/** Advance one player by `dt` seconds. Pure: returns a new state. */
export function stepPlayer(state: PlayerState, input: PlayerInput, dt: number = TICK_DT): PlayerState {
  const i = sanitizeInput(input);
  return {
    x: clamp(state.x + i.moveX * MOVE_SPEED * dt, -ARENA_HALF_SIZE, ARENA_HALF_SIZE),
    z: clamp(state.z + i.moveZ * MOVE_SPEED * dt, -ARENA_HALF_SIZE, ARENA_HALF_SIZE),
  };
}
