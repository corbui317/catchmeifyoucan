import { Room, type Client } from "@colyseus/core";
import {
  MAP_1,
  NO_INPUT,
  TICK_DT,
  TICK_RATE,
  runnerSpawn,
  sanitizeInput,
  spawnState,
  stepPlayer,
  type PlayerInput,
} from "@catchme/shared";
import { GameState, Player } from "./state";

/** Walking-skeleton room: everyone shares one arena, inputs in, authoritative positions out. */
export class GameRoom extends Room<GameState> {
  maxClients = 8;
  private inputs = new Map<string, PlayerInput>();

  onCreate() {
    this.setState(new GameState());
    this.onMessage("input", (client, message: Partial<PlayerInput>) => {
      this.inputs.set(client.sessionId, sanitizeInput(message));
    });
    this.setPatchRate(1000 / TICK_RATE);
    this.setSimulationInterval(() => this.tick(), TICK_DT * 1000);
  }

  onJoin(client: Client) {
    const p = new Player();
    // Skeleton: everyone is a runner on the outer ring (roles come with the round loop).
    const spawn = spawnState(runnerSpawn(MAP_1, this.clients.length - 1, this.maxClients));
    p.x = spawn.x;
    p.y = spawn.y;
    p.z = spawn.z;
    this.state.players.set(client.sessionId, p);
  }

  onLeave(client: Client) {
    this.state.players.delete(client.sessionId);
    this.inputs.delete(client.sessionId);
  }

  private tick() {
    this.state.players.forEach((p, id) => {
      const next = stepPlayer({ x: p.x, y: p.y, z: p.z }, this.inputs.get(id) ?? NO_INPUT);
      p.x = next.x;
      p.y = next.y;
      p.z = next.z;
    });
  }
}
