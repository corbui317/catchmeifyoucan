import { Room, type Client } from "@colyseus/core";
import {
  MAP_1,
  MAX_PLAYERS,
  PLAYER_STATE_KEYS,
  TICK_DT,
  TICK_RATE,
  clampRoundSeconds,
  createPlayerState,
  runnerSpawn,
  sanitizeInput,
  sanitizeProfile,
  spawnState,
  stepPlayer,
  type JoinOptions,
  type PlayerInput,
  type PlayerState,
} from "@catchme/shared";
import { GameState, Player } from "./state";

/** Inputs queued per player beyond this are dropped oldest-first, bounding input latency. */
const MAX_QUEUE = 8;

/** Walking-skeleton room: everyone shares one arena, inputs in, authoritative state out. */
export class GameRoom extends Room<GameState> {
  maxClients = MAX_PLAYERS;
  private queues = new Map<string, PlayerInput[]>();

  onCreate() {
    this.setState(new GameState());
    // Reachable only by room id (the share link), never listed.
    this.setPrivate(true);
    this.onMessage("setRoundLength", (client, seconds: unknown) => {
      if (client.sessionId === this.state.hostId) this.state.roundSeconds = clampRoundSeconds(seconds);
    });
    this.onMessage("input", (client, message: Partial<PlayerInput>) => {
      const q = this.queues.get(client.sessionId);
      if (!q) return;
      q.push(sanitizeInput(message));
      if (q.length > MAX_QUEUE) q.shift();
    });
    this.setPatchRate(1000 / TICK_RATE);
    this.setSimulationInterval(() => this.tick(), TICK_DT * 1000);
  }

  onJoin(client: Client, options?: JoinOptions) {
    const p = new Player();
    Object.assign(p, sanitizeProfile(options));
    if (!this.state.hostId) this.state.hostId = client.sessionId;
    // Skeleton: everyone is a runner on the outer ring (roles come with the round loop).
    const spawn = spawnState(runnerSpawn(MAP_1, this.clients.length - 1, this.maxClients));
    p.x = spawn.x;
    p.y = spawn.y;
    p.z = spawn.z;
    this.state.players.set(client.sessionId, p);
    this.queues.set(client.sessionId, []);
  }

  onLeave(client: Client) {
    this.state.players.delete(client.sessionId);
    this.queues.delete(client.sessionId);
    if (client.sessionId === this.state.hostId) {
      // Map preserves insertion order, so the first remaining player joined earliest.
      this.state.hostId = this.state.players.keys().next().value ?? "";
    }
  }

  /** Each tick consumes one queued input per player; players with no input wait (no free movement). */
  private tick() {
    this.state.players.forEach((p, id) => {
      const input = this.queues.get(id)?.shift();
      if (!input) return;
      const cur = createPlayerState(Object.fromEntries(PLAYER_STATE_KEYS.map((k) => [k, p[k]])) as Partial<PlayerState>);
      const next = stepPlayer(cur, input);
      for (const k of PLAYER_STATE_KEYS) p[k] = next[k];
      p.lastSeq = input.seq;
    });
  }
}
