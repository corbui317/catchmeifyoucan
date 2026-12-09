import { Room, type Client } from "@colyseus/core";
import { NO_INPUT, TICK_DT, TICK_RATE, sanitizeInput, stepPlayer, type PlayerInput } from "@catchme/shared";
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
    // Spread new players out a little so tabs don't overlap.
    p.x = (this.clients.length - 1) * 2;
    this.state.players.set(client.sessionId, p);
  }

  onLeave(client: Client) {
    this.state.players.delete(client.sessionId);
    this.inputs.delete(client.sessionId);
  }

  private tick() {
    this.state.players.forEach((p, id) => {
      const next = stepPlayer({ x: p.x, z: p.z }, this.inputs.get(id) ?? NO_INPUT);
      p.x = next.x;
      p.z = next.z;
    });
  }
}
