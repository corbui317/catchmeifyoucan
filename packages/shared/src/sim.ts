import { TICK_DT, TUNING } from "./config";

export { TICK_DT, TICK_RATE, TUNING } from "./config";

// Back-compat aliases for the walking skeleton.
export const MOVE_SPEED = TUNING.moveSpeed;
export const ARENA_HALF_SIZE = TUNING.arenaHalfSize;

/** One tick of player input. Axes are in -1..1; x is right, z is toward the camera/back. */
export interface PlayerInput {
  /** Monotonic sequence number, echoed back by the server for reconciliation. */
  seq: number;
  moveX: number;
  moveZ: number;
  sprint: boolean;
  jump: boolean;
  dive: boolean;
}

export const DIVE_NONE = 0;
export const DIVE_LUNGE = 1;
export const DIVE_GROUND = 2;

export interface PlayerState {
  x: number;
  y: number;
  z: number;
  /** Vertical velocity (units/s). */
  vy: number;
  stamina: number;
  /** Seconds since the player last sprinted. */
  sprintRest: number;
  /** DIVE_NONE, DIVE_LUNGE or DIVE_GROUND. */
  dive: number;
  /** Seconds left in the current lunge / ground phase. */
  diveTimer: number;
  /** Seconds until another dive may start. */
  diveCooldown: number;
  /** Unit facing direction on the ground plane (last non-zero move input). */
  faceX: number;
  faceZ: number;
  /** Per-player speed multiplier (1 normally, 1.1 for the chaser). */
  speedMul: number;
}

/** Every PlayerState key, for copying into the network schema. */
export const PLAYER_STATE_KEYS = [
  "x", "y", "z", "vy", "stamina", "sprintRest", "dive", "diveTimer", "diveCooldown", "faceX", "faceZ", "speedMul",
] as const satisfies readonly (keyof PlayerState)[];

export const NO_INPUT: PlayerInput = { seq: 0, moveX: 0, moveZ: 0, sprint: false, jump: false, dive: false };

export function createPlayerState(init: Partial<PlayerState> = {}): PlayerState {
  return {
    x: 0, y: 0, z: 0, vy: 0,
    stamina: TUNING.staminaMax, sprintRest: 0,
    dive: DIVE_NONE, diveTimer: 0, diveCooldown: 0,
    faceX: 0, faceZ: -1,
    speedMul: 1,
    ...init,
  };
}

const EPS = 1e-9;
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
  const seq = Number(input?.seq);
  return {
    seq: Number.isFinite(seq) ? seq : 0,
    moveX: x,
    moveZ: z,
    sprint: input?.sprint === true,
    jump: input?.jump === true,
    dive: input?.dive === true,
  };
}

/** Advance one player by `dt` seconds. Pure: returns a new state. */
export function stepPlayer(state: PlayerState, input: Partial<PlayerInput>, dt: number = TICK_DT): PlayerState {
  const i = sanitizeInput(input);
  const s: PlayerState = { ...state };
  const T = TUNING;
  const wantsMove = i.moveX !== 0 || i.moveZ !== 0;
  const grounded = s.y <= 0 && s.vy <= 0;

  // --- dive phases ---
  if (s.dive === DIVE_NONE) {
    s.diveCooldown = Math.max(0, s.diveCooldown - dt);
    if (i.dive && grounded && s.diveCooldown <= EPS) {
      s.dive = DIVE_LUNGE;
      s.diveTimer = T.diveLungeTime;
    }
  }

  // --- horizontal movement ---
  let vx = 0;
  let vz = 0;
  let sprinting = false;
  if (s.dive === DIVE_LUNGE) {
    const speed = T.moveSpeed * s.speedMul * T.diveSpeedMultiplier;
    vx = s.faceX * speed;
    vz = s.faceZ * speed;
    s.diveTimer -= dt;
    if (s.diveTimer <= EPS) {
      s.dive = DIVE_GROUND;
      s.diveTimer = T.diveGroundTime;
    }
  } else if (s.dive === DIVE_GROUND) {
    s.diveTimer -= dt;
    if (s.diveTimer <= EPS) {
      s.dive = DIVE_NONE;
      s.diveTimer = 0;
      s.diveCooldown = T.diveCooldown;
    }
  } else if (wantsMove) {
    sprinting = i.sprint && s.stamina > 0;
    const speed = T.moveSpeed * s.speedMul * (sprinting ? T.sprintMultiplier : 1);
    const len = Math.hypot(i.moveX, i.moveZ);
    vx = i.moveX * speed;
    vz = i.moveZ * speed;
    s.faceX = i.moveX / len;
    s.faceZ = i.moveZ / len;
  }
  s.x = clamp(s.x + vx * dt, -T.arenaHalfSize, T.arenaHalfSize);
  s.z = clamp(s.z + vz * dt, -T.arenaHalfSize, T.arenaHalfSize);

  // --- stamina ---
  if (sprinting) {
    s.stamina = Math.max(0, s.stamina - T.staminaDrainPerSec * dt);
    s.sprintRest = 0;
  } else {
    s.sprintRest += dt;
    if (s.sprintRest >= T.staminaRefillDelay - EPS) {
      s.stamina = Math.min(T.staminaMax, s.stamina + T.staminaRefillPerSec * dt);
    }
  }

  // --- vertical ---
  if (i.jump && grounded && s.dive === DIVE_NONE) s.vy = T.jumpVelocity;
  if (s.y > 0 || s.vy > 0) {
    s.vy -= T.gravity * dt;
    s.y += s.vy * dt;
    if (s.y <= 0) {
      s.y = 0;
      s.vy = 0;
    }
  }
  return s;
}
