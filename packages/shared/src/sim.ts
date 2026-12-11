import { PLAYER_SCALE, TICK_DT, TUNING } from "./config";
import { MAP_1, groundHeight, groundHeightUnderBody, pushInsideBorder, pushOffHighGround, pushOutOfMapCover, pushOutOfMapWalls, surfaceHeight, type MapDef, type PlanPoint, type SpawnPoint } from "./map";

export { TICK_DT, TICK_RATE, TUNING } from "./config";

// Back-compat aliases for the walking skeleton.
export const MOVE_SPEED = TUNING.moveSpeed;
export const ARENA_HALF_SIZE = TUNING.arenaHalfSize;

/** Collision radius of a player in plan view. */
export const PLAYER_RADIUS = 0.5 * PLAYER_SCALE;

/** Highest ledge a player can walk up in one tick. Taller ledges (ring edges, ramp flanks) block. */
export const MAX_STEP_UP = 0.5;

/** One tick of player input. Axes are in -1..1; x is right, z is toward the camera/back. */
export interface PlayerInput {
  /** Monotonic sequence number, echoed back by the server for reconciliation. */
  seq: number;
  moveX: number;
  moveZ: number;
  sprint: boolean;
  jump: boolean;
  dive: boolean;
  slide: boolean;
  /** The use-item button is down. The server acts on a fresh press. */
  use: boolean;
  /** Where the camera crosshair points: a unit vector, or all zeros when not aiming (the shot then goes where the player faces). */
  aimX: number;
  aimY: number;
  aimZ: number;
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
  /** 1 while sliding, else 0. */
  slide: number;
  /** Seconds left in the slide at sprint speed. */
  slideTimer: number;
  /** Seconds left easing from slide speed back to the player's input speed. */
  slideBlend: number;
  /** Seconds until another slide may start. */
  slideCooldown: number;
  /** Unit facing direction on the ground plane (last non-zero move input). */
  faceX: number;
  faceZ: number;
  /** Per-player speed multiplier (1 normally, 1.1 for the chaser). */
  speedMul: number;
  /** 1 while the double-jump power-up is active (set by the server's round rules), else 0. */
  doubleJump: number;
  /** Seconds left knocked down by a pistol hit: no input is acted on, and an ongoing dive or slide ends. A ladder climber must let go too. */
  stun: number;
  /** 1 once the extra air jump has been spent this airtime. */
  airJumpUsed: number;
  /** 1 if jump was held on the previous tick, so an air jump needs a fresh press. */
  jumpHeld: number;
}

/** Every PlayerState key, for copying into the network schema. */
export const PLAYER_STATE_KEYS = [
  "x", "y", "z", "vy", "stamina", "sprintRest", "dive", "diveTimer", "diveCooldown", "slide", "slideTimer", "slideBlend", "slideCooldown", "faceX", "faceZ", "speedMul",
  "doubleJump", "airJumpUsed", "jumpHeld", "stun",
] as const satisfies readonly (keyof PlayerState)[];

export const NO_INPUT: PlayerInput = { seq: 0, moveX: 0, moveZ: 0, sprint: false, jump: false, dive: false, slide: false, use: false, aimX: 0, aimY: 0, aimZ: 0 };

/** A player standing on the ground at a spawn point. */
export function spawnState(p: SpawnPoint, map: MapDef = MAP_1): PlayerState {
  return createPlayerState({ x: p.x, y: groundHeight(map, p.x, p.z), z: p.z });
}

export function createPlayerState(init: Partial<PlayerState> = {}): PlayerState {
  return {
    x: 0, y: 0, z: 0, vy: 0,
    stamina: TUNING.staminaMax, sprintRest: 0,
    dive: DIVE_NONE, diveTimer: 0, diveCooldown: 0,
    slide: 0, slideTimer: 0, slideBlend: 0, slideCooldown: 0,
    faceX: 0, faceZ: -1,
    speedMul: 1,
    doubleJump: 0, airJumpUsed: 0, jumpHeld: 0, stun: 0,
    ...init,
  };
}

const EPS = 1e-9;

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
  let ax = Number(input?.aimX);
  let ay = Number(input?.aimY);
  let az = Number(input?.aimZ);
  const alen = Math.hypot(ax, ay, az);
  if (![ax, ay, az].every(Number.isFinite) || alen < 1e-6) ax = ay = az = 0;
  else {
    ax /= alen;
    ay /= alen;
    az /= alen;
  }
  return {
    seq: Number.isFinite(seq) ? seq : 0,
    moveX: x,
    moveZ: z,
    sprint: input?.sprint === true,
    jump: input?.jump === true,
    dive: input?.dive === true,
    slide: input?.slide === true,
    use: input?.use === true,
    aimX: ax,
    aimY: ay,
    aimZ: az,
  };
}

/** Keep a position inside the arena boundary and out of the pieces that block a body at feet height `y`. */
function resolve(map: MapDef, x: number, z: number, y: number): PlanPoint {
  let p = { x, z };
  for (let pass = 0; pass < 2; pass++) {
    p = pushOutOfMapWalls(map, p.x, p.z, PLAYER_RADIUS, y);
    p = pushOutOfMapCover(map, p.x, p.z, PLAYER_RADIUS, y);
  }
  return pushInsideBorder(map, p.x, p.z, PLAYER_RADIUS);
}

/**
 * Advance one player by `dt` seconds on `map`. Pure: returns a new state.
 * Walls and cover with a walkable top only block a body whose feet are below the top; a body above lands and stands on it, and walking off an edge is a fall. Walls and the boundary push the player out (so they slide along them); ledges higher than
 * MAX_STEP_UP anywhere under the player's body (not just its center) block the move on the blocked axis only. `y` is the feet height: it follows the
 * ground while grounded and is a ballistic arc while jumping.
 */
export function stepPlayer(
  state: PlayerState,
  input: Partial<PlayerInput>,
  dt: number = TICK_DT,
  map: MapDef = MAP_1,
): PlayerState {
  let i = sanitizeInput(input);
  const s: PlayerState = { ...state };
  const T = TUNING;
  if (s.stun > EPS) {
    // Knocked down: nothing the player presses counts, and any dive or slide is over.
    i = { ...NO_INPUT, seq: i.seq };
    s.stun = Math.max(0, s.stun - dt);
    s.dive = DIVE_NONE;
    s.diveTimer = 0;
    s.slide = 0;
    s.slideTimer = 0;
    s.slideBlend = 0;
  }
  const wantsMove = i.moveX !== 0 || i.moveZ !== 0;
  const grounded = s.vy <= 0 && s.y <= surfaceHeight(map, s.x, s.z) + EPS;

  // --- dive phases ---
  if (s.dive === DIVE_NONE) {
    s.diveCooldown = Math.max(0, s.diveCooldown - dt);
    if (i.dive && grounded && s.slide === 0 && s.diveCooldown <= EPS) {
      s.dive = DIVE_LUNGE;
      s.diveTimer = T.diveLungeTime;
    }
  }

  // --- slide: only out of a sprint (moving, stamina left) on the ground ---
  if (s.slide === 0) {
    s.slideCooldown = Math.max(0, s.slideCooldown - dt);
    if (i.slide && i.sprint && wantsMove && s.stamina > 0 && grounded && s.dive === DIVE_NONE && s.slideCooldown <= EPS) {
      const len = Math.hypot(i.moveX, i.moveZ);
      s.faceX = i.moveX / len;
      s.faceZ = i.moveZ / len;
      s.slide = 1;
      s.slideTimer = T.slideTime;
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
  } else if (s.slide === 1) {
    // Straight along the facing at sprint speed; steering resumes in the blend afterwards.
    sprinting = true;
    const speed = T.moveSpeed * s.speedMul * T.sprintMultiplier;
    vx = s.faceX * speed;
    vz = s.faceZ * speed;
    s.slideTimer -= dt;
    if (s.slideTimer <= EPS) {
      s.slide = 0;
      s.slideTimer = 0;
      s.slideBlend = T.slideBlendTime;
      s.slideCooldown = T.slideCooldown;
    }
  } else {
    let dirX = s.faceX;
    let dirZ = s.faceZ;
    let speed = 0;
    if (wantsMove) {
      sprinting = i.sprint && s.stamina > 0;
      const len0 = Math.hypot(i.moveX, i.moveZ); // stick deflection scales speed
      speed = T.moveSpeed * s.speedMul * (sprinting ? T.sprintMultiplier : 1) * Math.min(1, len0);
      const len = Math.hypot(i.moveX, i.moveZ);
      dirX = i.moveX / len;
      dirZ = i.moveZ / len;
      s.faceX = dirX;
      s.faceZ = dirZ;
    }
    if (s.slideBlend > 0) {
      // Ease from slide speed to what the input asks for, so ending a slide never jolts.
      const k = Math.min(1, s.slideBlend / T.slideBlendTime);
      speed = speed + (T.moveSpeed * s.speedMul * T.sprintMultiplier - speed) * k;
      s.slideBlend = Math.max(0, s.slideBlend - dt);
    }
    vx = dirX * speed;
    vz = dirZ * speed;
  }
  const attempt = (mx: number, mz: number): PlanPoint | null => {
    const p = resolve(map, s.x + mx, s.z + mz, s.y);
    return groundHeightUnderBody(map, p.x, p.z, PLAYER_RADIUS) - s.y > MAX_STEP_UP ? null : p;
  };
  const moved = attempt(vx * dt, vz * dt) ?? attempt(vx * dt, 0) ?? attempt(0, vz * dt) ?? resolve(map, s.x, s.z, s.y);
  // A body left beside a cliff or ramp flank (after dropping off its side) is eased back out of it.
  const eased = pushOffHighGround(map, moved.x, moved.z, s.y, PLAYER_RADIUS, MAX_STEP_UP);
  const settled = resolve(map, eased.x, eased.z, s.y);
  s.x = settled.x;
  s.z = settled.z;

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
  const ground = surfaceHeight(map, s.x, s.z);
  const jumping = i.jump && grounded && s.dive === DIVE_NONE && s.slide === 0;
  // A second, full jump in the air: needs the power-up and a fresh press, once per airtime.
  const airJump = !jumping && !grounded && i.jump && !s.jumpHeld && s.doubleJump > 0 && s.airJumpUsed === 0 && s.dive === DIVE_NONE;
  if (jumping) s.vy = T.jumpVelocity;
  if (airJump) {
    s.vy = T.jumpVelocity;
    s.airJumpUsed = 1;
  }
  s.jumpHeld = i.jump ? 1 : 0;
  // Walking down a slope keeps the feet on it; only steeper drops (cliffs) are a fall.
  if (grounded && !jumping && s.y - ground <= MAX_STEP_UP) s.y = ground;
  if (s.vy > 0 || s.y > ground + EPS) {
    s.vy -= T.gravity * dt;
    s.y += s.vy * dt;
  }
  if (s.y <= ground + EPS && s.vy <= 0) {
    s.y = ground;
    s.vy = 0;
    s.airJumpUsed = 0;
  }
  return s;
}
