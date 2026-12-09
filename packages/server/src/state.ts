import { Schema, MapSchema, defineTypes } from "@colyseus/schema";
import { DEFAULT_ROUND_SECONDS } from "@catchme/shared";

export class Player extends Schema {
  x = 0;
  z = 0;
  nickname = "Player";
  color = "#e6194b";
  hat = "none";
}
defineTypes(Player, {
  x: "number",
  z: "number",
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
