import { Schema, MapSchema, ArraySchema, defineTypes } from "@colyseus/schema";
import { DEFAULT_MAP_ID, DEFAULT_ROUND_SECONDS, PICKUP_TYPES, equalOdds } from "@catchme/shared";

export class Player extends Schema {
  x = 0;
  y = 0;
  z = 0;
  vy = 0;
  stamina = 1;
  sprintRest = 0;
  dive = 0;
  diveTimer = 0;
  diveCooldown = 0;
  slide = 0;
  slideTimer = 0;
  slideBlend = 0;
  slideCooldown = 0;
  faceX = 0;
  faceZ = -1;
  speedMul = 1;
  doubleJump = 0;
  glide = 0;
  invulnerable = 0;
  airJumpUsed = 0;
  jumpHeld = 0;
  climb = 0;
  ladderCooldown = 0;
  /** Seconds left knocked down by a pistol hit. */
  stun = 0;
  /** Seconds left in a grapple pull, and where it pulls the feet to. */
  grapple = 0;
  grappleX = 0;
  grappleY = 0;
  grappleZ = 0;
  /** Active power-up type ("" for none) and seconds left on it. */
  powerUp = "";
  powerUpLeft = 0;
  /** What the item slot holds ("" for empty). */
  item = "";
  /** Last input seq the server applied, for client reconciliation. */
  lastSeq = 0;
  nickname = "Player";
  color = "#e6194b";
  hat = "none";
  /** "" in the lobby, else "chaser", "runner" or "spectator" (joined mid-round). */
  role = "";
  /** Caught runners are knocked down and out of play until the next round. */
  caught = false;
  /** Total points this player has earned in this room. */
  score = 0;
  /** Points earned in the most recent round. */
  lastRoundScore = 0;
}
defineTypes(Player, {
  x: "number", y: "number", z: "number", vy: "number",
  stamina: "number", sprintRest: "number",
  dive: "number", diveTimer: "number", diveCooldown: "number",
  slide: "number", slideTimer: "number", slideBlend: "number", slideCooldown: "number",
  faceX: "number", faceZ: "number", speedMul: "number",
  doubleJump: "number", glide: "number", invulnerable: "number", airJumpUsed: "number", jumpHeld: "number", climb: "number", ladderCooldown: "number", stun: "number", grapple: "number", grappleX: "number", grappleY: "number", grappleZ: "number",
  powerUp: "string", powerUpLeft: "number", item: "string",
  lastSeq: "number",
  nickname: "string",
  color: "string",
  hat: "string",
  role: "string",
  caught: "boolean",
  score: "number",
  lastRoundScore: "number",
});

/** A pickup pad: where it is, whether it holds something, what, and seconds until it refills. */
export class PadState extends Schema {
  x = 0;
  y = 0;
  z = 0;
  full = false;
  refillLeft = 0;
  kind = "";
}
defineTypes(PadState, { x: "number", y: "number", z: "number", full: "boolean", refillLeft: "number", kind: "string" });

/** A smoke cloud: where it sits and the seconds it has left. */
export class SmokeState extends Schema {
  x = 0;
  y = 0;
  z = 0;
  left = 0;
}
defineTypes(SmokeState, { x: "number", y: "number", z: "number", left: "number" });

export class GameState extends Schema {
  players = new MapSchema<Player>();
  hostId = "";
  roundSeconds = DEFAULT_ROUND_SECONDS;
  /** Id of the selected map (see MAPS in shared); host-set in the lobby. */
  mapId = DEFAULT_MAP_ID;
  /** "lobby" | "headstart" | "running" | "ended". */
  phase = "lobby";
  chaserId = "";
  /** Seconds of head start remaining (0 once running). */
  headstartLeft = 0;
  /** Seconds left on the round timer. */
  timeLeft = 0;
  /** "" until the round ends, then "chaser" | "runners" | "none". */
  winner = "";
  /** Rounds finished in this room; 0 until the first scoreboard. */
  roundsPlayed = 0;
  /** Host switch "Power-ups and items": off means a round has no pads. */
  powerups = true;
  /** Pickup odds as whole percentages totalling 100, in PICKUP_TYPES order; host-set on the lobby dashboard. */
  odds = new ArraySchema<number>(...PICKUP_TYPES.map((t) => equalOdds()[t]));
  /** This round's pickup pads; empty outside a round or when power-ups are off. */
  pads = new ArraySchema<PadState>();
  /** Smoke clouds in play. */
  smokes = new ArraySchema<SmokeState>();
}
defineTypes(GameState, {
  players: { map: Player },
  hostId: "string",
  roundSeconds: "number",
  mapId: "string",
  phase: "string",
  chaserId: "string",
  headstartLeft: "number",
  timeLeft: "number",
  winner: "string",
  roundsPlayed: "number",
  powerups: "boolean",
  odds: ["number"],
  pads: [PadState],
  smokes: [SmokeState],
});
