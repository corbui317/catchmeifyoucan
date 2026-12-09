import { Schema, MapSchema, defineTypes } from "@colyseus/schema";

export class Player extends Schema {
  x = 0;
  y = 0;
  z = 0;
}
defineTypes(Player, { x: "number", y: "number", z: "number" });

export class GameState extends Schema {
  players = new MapSchema<Player>();
}
defineTypes(GameState, { players: { map: Player } });
