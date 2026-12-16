/**
 * All movement tuning lives here. Server and client import the same values,
 * so a tweak changes both at once. Distances are world units, times seconds.
 */
/** One size scale for every player-sized quantity: collision radius, catch reach and height, model, camera. */
export const PLAYER_SCALE = 1.5;

export const TUNING = {
  /** Server tick rate in Hz. Simulation always advances in steps of 1 / tickRate. */
  tickRate: 30,

  /** Base run speed (units/s). */
  moveSpeed: 6,
  /** Run speed multiplier while sprinting. */
  sprintMultiplier: 1.6,
  /** Speed multiplier the chaser gets (applied via PlayerState.speedMul). */
  chaserSpeedMultiplier: 1.1,

  /** Stamina is 0..staminaMax. */
  staminaMax: 1,
  /** Stamina lost per second of sprinting (full bar lasts 9 s). */
  staminaDrainPerSec: 1 / 9,
  /** Seconds without sprinting before stamina starts refilling. */
  staminaRefillDelay: 1,
  /** Stamina regained per second once refilling (empty to full in 6 s). */
  staminaRefillPerSec: 1 / 6,

  /** Upward speed at jump start (units/s). */
  jumpVelocity: 8,
  /** Downward acceleration (units/s^2). */
  gravity: 24,

  /** Dive lunge duration, speed as a multiple of run speed. */
  diveLungeTime: 0.3,
  diveSpeedMultiplier: 2.2,
  /** Seconds lying on the ground after the lunge, unable to act. */
  diveGroundTime: 0.7,
  /** Seconds after getting up before another dive is allowed. */
  diveCooldown: 0.5,

  /** Slide (out of a sprint): seconds at sprint speed, then seconds easing back to run/sprint speed. */
  slideTime: 0.7,
  slideBlendTime: 0.25,
  /** Seconds after a slide ends before another may start. */
  slideCooldown: 1,
  /** Longest a slide may run past slideTime to get clear of an opening (seconds). */
  slideMaxExtension: 1,

  /** Seconds the chaser is frozen at the start of a round while runners scatter. */
  headStartSeconds: 5,
  /** Extra reach (units) added to touching distance so near misses still count for the chaser. */
  catchMargin: 0.3 * PLAYER_SCALE,
  /** Max height difference (units) between feet for a touch to count. */
  catchHeight: 1.5 * PLAYER_SCALE,
  /** Lag compensation never rewinds runners further back than this (ms). */
  lagCompCapMs: 250,

  /** A pad is touched when a player's center is within this distance in plan view; also the clear space around a pad. */
  padRadius: 1.5,
  /** Max height difference (units) between a player's feet and a pad for a touch to count. */
  padTouchHeight: 1.5,
  /** Nearest to the chaser's spawn a pad may be (units). */
  padMinChaserDistance: 10,
  /** Seconds before a taken pad fills again. */
  padRefillSeconds: 30,
  /** Seconds before a lobby pad (the practice pad and the course's pads) fills again (short, so practice is quick). */
  lobbyPadRefillSeconds: 3,
  /** After the course's finish button fires it stays down this long before it can fire again. */
  courseButtonCooldownSeconds: 3,
  /** Seconds the double-jump power-up lasts. */
  doubleJumpSeconds: 10,
  /** Seconds the glide power-up lasts. */
  glideSeconds: 10,
  /** Fastest fall (units/s) while gliding with jump held. */
  glideFallSpeed: 2,
  /** Seconds the invulnerability power-up lasts. */
  invulnerableSeconds: 6,

  /** Climbing speed on a ladder (units/s). */
  ladderSpeed: 3,
  /** Seconds after letting go of or stepping off a ladder before it can be grabbed again. */
  ladderRegrabSeconds: 0.4,
  /** Upward speed when jumping off a ladder (units/s). */
  ladderJumpOffVelocity: 4,

  /** Pistol: hitscan range, stun and knockdown length, and the height of the body a shot can hit (units, seconds). */
  pistolRange: 40,
  pistolStunSeconds: 2,
  pistolHitHeight: 1.2 * PLAYER_SCALE,
  /** Height above a player's feet that a shot starts from: the orbit camera's pivot, which the crosshair ray passes through. */
  aimOriginHeight: 1.5 * PLAYER_SCALE,

  /** Smoke bomb: farthest a throw lands from the thrower, cloud radius and height, and how long a cloud lasts (units, seconds). */
  smokeThrowRange: 5,
  smokeRadius: 2.5,
  smokeHeight: 4,
  smokeSeconds: 8,

  /** Grapple: how far it reaches, how fast it pulls (units, units/s), and how far below a roof's edge an aim still lands on it. */
  grappleRange: 25,
  grappleSpeed: 32,
  grappleRoofReach: 2,

  /** Half the side length of the (temporary) square play area. */
  arenaHalfSize: 20,

  /** Remote players are rendered this far in the past so there is always a snapshot to blend toward. */
  interpolationDelayMs: 100,
  /** Client snaps instead of smoothing when a server correction is larger than this (units). */
  reconcileSnapDistance: 3,
  /** Rate (1/s) at which the client's visual correction offset decays. */
  reconcileSmoothing: 12,
} as const;

export const TICK_RATE = TUNING.tickRate;
export const TICK_DT = 1 / TICK_RATE;
