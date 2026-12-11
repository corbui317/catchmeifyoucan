import { Schema, MapSchema, defineTypes } from "@colyseus/schema";
import { DEFAULT_MAP_ID, DEFAULT_ROUND_SECONDS } from "@catchme/shared";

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
  lastSeq: "number",
  nickname: "string",
  color: "string",
  hat: "string",
  role: "string",
  caught: "boolean",
  score: "number",
  lastRoundScore: "number",
});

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
});
