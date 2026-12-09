import { Schema, MapSchema, defineTypes } from "@colyseus/schema";
import { DEFAULT_ROUND_SECONDS } from "@catchme/shared";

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
  faceX = 0;
  faceZ = -1;
  speedMul = 1;
  /** Last input seq the server applied, for client reconciliation. */
  lastSeq = 0;
  nickname = "Player";
  color = "#e6194b";
  hat = "none";
}
defineTypes(Player, {
  x: "number", y: "number", z: "number", vy: "number",
  stamina: "number", sprintRest: "number",
  dive: "number", diveTimer: "number", diveCooldown: "number",
  faceX: "number", faceZ: "number", speedMul: "number",
  lastSeq: "number",
  nickname: "string",
  color: "string",
  hat: "string",
});

export class GameState extends Schema {
  players = new MapSchema<Player>();
  hostId = "";
  roundSeconds = DEFAULT_ROUND_SECONDS;
}
defineTypes(GameState, {
  players: { map: Player },
  hostId: "string",
  roundSeconds: "number",
});
