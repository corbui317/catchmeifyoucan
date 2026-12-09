import { Room, type Client } from "@colyseus/core";
import {
  MAP_1,
  MAX_PLAYERS,
  MIN_PLAYERS,
  NO_INPUT,
  Round,
  TUNING,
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
  type RoundEvent,
} from "@catchme/shared";
import { GameState, Player } from "./state";

/** Inputs queued per player beyond this are dropped oldest-first, bounding input latency. */
const MAX_QUEUE = 8;

/** One game room: lobby, then rounds of tag. Inputs in, authoritative state out. */
export class GameRoom extends Room<GameState> {
  maxClients = MAX_PLAYERS;
  private queues = new Map<string, PlayerInput[]>();
  private round: Round | undefined;
  /** Chaser's reported round-trip time (ms), untrusted; clamped when used. */
  private rtt = new Map<string, number>();
  private lastChaser = "";
  /** Overridable in tests so they need not wait out the real head start. */
  protected headStartSeconds: number = TUNING.headStartSeconds;

  onCreate() {
    this.setState(new GameState());
    // Reachable only by room id (the share link), never listed.
    this.setPrivate(true);
    this.onMessage("setRoundLength", (client, seconds: unknown) => {
      if (client.sessionId === this.state.hostId) this.state.roundSeconds = clampRoundSeconds(seconds);
    });
    this.onMessage("start", (client) => {
      if (client.sessionId === this.state.hostId) this.startRound();
    });
    this.onMessage("ping", (client, t: unknown) => client.send("pong", t));
    this.onMessage("latency", (client, ms: unknown) => {
      const n = Number(ms);
      if (Number.isFinite(n)) this.rtt.set(client.sessionId, Math.min(1000, Math.max(0, n)));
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
    // Mid-round joiners spectate until the next round; otherwise stand on the outer ring.
    if (this.round && this.round.phase !== "ended") p.role = "spectator";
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
    this.rtt.delete(client.sessionId);
    if (this.round) this.applyEvents(this.round.removePlayer(client.sessionId));
    if (client.sessionId === this.state.hostId) {
      // Map preserves insertion order, so the first remaining player joined earliest.
      this.state.hostId = this.state.players.keys().next().value ?? "";
    }
  }

  /** Host starts a round from the lobby or after one ended: pick the chaser, spawn everyone. */
  private startRound() {
    const phase = this.state.phase;
    if (phase !== "lobby" && phase !== "ended") return;
    const ids = [...this.state.players.keys()];
    if (ids.length < MIN_PLAYERS) return;
    // First round: random chaser. After that the role rotates to the next player in join order.
    const prev = ids.indexOf(this.lastChaser);
    const chaserId = prev >= 0 ? ids[(prev + 1) % ids.length]! : ids[Math.floor(Math.random() * ids.length)]!;
    this.lastChaser = chaserId;
    this.round = new Round({ chaserId, runnerIds: ids.filter((id) => id !== chaserId), seconds: this.state.roundSeconds, headStartSeconds: this.headStartSeconds });
    this.state.chaserId = chaserId;
    this.state.winner = "";
    this.state.phase = this.round.phase;
    this.state.players.forEach((p, id) => {
      p.role = id === chaserId ? "chaser" : "runner";
      p.caught = false;
      p.dive = 0;
      p.diveTimer = 0;
      p.vy = 0;
      p.stamina = TUNING.staminaMax;
    });
    this.syncRound();
  }

  private applyEvents(events: RoundEvent[]) {
    for (const e of events) {
      if (e.type === "caught") {
        const p = this.state.players.get(e.runnerId);
        if (p) p.caught = true;
      } else if (e.type === "ended") {
        this.state.winner = e.winner;
      }
    }
    if (this.round) this.syncRound();
  }

  /** Copy the round's authoritative numbers into the synced state. */
  private syncRound() {
    const r = this.round!;
    this.state.phase = r.phase;
    this.state.headstartLeft = r.headstartLeft;
    this.state.timeLeft = r.timeLeft;
    for (const [id, s] of r.states) {
      const p = this.state.players.get(id);
      if (p) for (const k of PLAYER_STATE_KEYS) p[k] = s[k];
    }
  }

  /** Each tick consumes one queued input per player; players with no input wait (no free movement). */
  private tick() {
    const inputs = new Map<string, PlayerInput>();
    for (const id of this.state.players.keys()) {
      const input = this.queues.get(id)?.shift();
      if (input) inputs.set(id, input);
    }
    const round = this.round;
    const inRound = round && round.phase !== "ended";
    if (round && inRound) {
      const lagMs = (this.rtt.get(round.chaserId) ?? 0) / 2 + TUNING.interpolationDelayMs;
      const events = round.step(inputs, lagMs);
      this.applyEvents(events);
    }
    this.state.players.forEach((p, id) => {
      const input = inputs.get(id);
      if (!input) return;
      p.lastSeq = input.seq;
      if (inRound && round.has(id)) return; // the round already moved this player
      // Lobby, ended screen and spectators: free movement unless knocked down.
      const cur = createPlayerState(Object.fromEntries(PLAYER_STATE_KEYS.map((k) => [k, p[k]])) as Partial<PlayerState>);
      const next = stepPlayer(cur, p.caught || p.role === "spectator" ? { ...NO_INPUT, seq: input.seq } : input);
      for (const k of PLAYER_STATE_KEYS) p[k] = next[k];
    });
  }
}
