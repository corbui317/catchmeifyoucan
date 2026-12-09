import { Room, type Client } from "@colyseus/core";
import {
  MAX_PLAYERS,
  NO_INPUT,
  TICK_DT,
  TICK_RATE,
  clampRoundSeconds,
  sanitizeInput,
  sanitizeProfile,
  stepPlayer,
  type JoinOptions,
  type PlayerInput,
} from "@catchme/shared";
import { GameState, Player } from "./state";

/** Walking-skeleton room: everyone shares one arena, inputs in, authoritative positions out. */
export class GameRoom extends Room<GameState> {
  maxClients = MAX_PLAYERS;
  private inputs = new Map<string, PlayerInput>();

  onCreate() {
    this.setState(new GameState());
    // Reachable only by room id (the share link), never listed.
    this.setPrivate(true);
    this.onMessage("setRoundLength", (client, seconds: unknown) => {
      if (client.sessionId === this.state.hostId) this.state.roundSeconds = clampRoundSeconds(seconds);
    });
    this.onMessage("input", (client, message: Partial<PlayerInput>) => {
      this.inputs.set(client.sessionId, sanitizeInput(message));
    });
    this.setPatchRate(1000 / TICK_RATE);
    this.setSimulationInterval(() => this.tick(), TICK_DT * 1000);
  }

  onJoin(client: Client, options?: JoinOptions) {
    const p = new Player();
    Object.assign(p, sanitizeProfile(options));
    if (!this.state.hostId) this.state.hostId = client.sessionId;
    // Spread new players out a little so tabs don't overlap.
    p.x = (this.clients.length - 1) * 2;
    this.state.players.set(client.sessionId, p);
  }

  onLeave(client: Client) {
    this.state.players.delete(client.sessionId);
    this.inputs.delete(client.sessionId);
    if (client.sessionId === this.state.hostId) {
      // Map preserves insertion order, so the first remaining player joined earliest.
      this.state.hostId = this.state.players.keys().next().value ?? "";
    }
  }

  private tick() {
    this.state.players.forEach((p, id) => {
      const next = stepPlayer({ x: p.x, z: p.z }, this.inputs.get(id) ?? NO_INPUT);
      p.x = next.x;
      p.z = next.z;
    });
  }
}
