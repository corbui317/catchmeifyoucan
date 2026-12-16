import { Room, matchMaker, type Client } from "@colyseus/core";
import {
  generateRoomCode,
  getMap,
  LOBBY_MAP,
  LobbyPractice,
  isItem,
  powerUpFlags,
  lobbySpawn,
  isMapId,
  MAX_PLAYERS,
  MIN_PLAYERS,
  NO_INPUT,
  Round,
  TUNING,
  PLAYER_STATE_KEYS,
  TICK_DT,
  TICK_RATE,
  CHAT_RATE_LIMIT,
  chatRecipients,
  chatTextFromMessage,
  chaserViewLagMs,
  clampRoundSeconds,
  PICKUP_NAMES,
  PICKUP_TYPES,
  oddsToWeights,
  parseOddsMessage,
  setOdd,
  type OddsPercents,
  createPlayerState,
  pickChaser,
  runnerSpawn,
  scoreRound,
  sanitizeInput,
  sanitizeProfile,
  spawnState,
  stepPlayer,
  type JoinOptions,
  type PlayerInput,
  type PlayerState,
  type RoundEvent,
  type ItemEvent,
  type SmokeCloud,
} from "@catchme/shared";
import { GameState, PadState, Player, SmokeState } from "./state";

/** Inputs queued per player beyond this are dropped oldest-first, bounding input latency. */
const MAX_QUEUE = 8;

/** One game room: lobby, then rounds of tag. Inputs in, authoritative state out. */
/** Codes picked by rooms still being created here, before the matchmaker lists them; stops two rooms taking one code. */
const claimedCodes = new Set<string>();

/** A fresh code that no live room uses, held until the room is disposed. Throws rather than fall back to an unjoinable id. */
export async function claimRoomCode(generate: () => string = generateRoomCode): Promise<string> {
  for (let i = 0; i < 50; i++) {
    const code = generate();
    if (claimedCodes.has(code)) continue;
    claimedCodes.add(code);
    if (!(await matchMaker.getRoomById(code))) return code;
    claimedCodes.delete(code);
  }
  throw new Error("could not find a free room code");
}

export const releaseRoomCode = (code: string) => claimedCodes.delete(code);

export class GameRoom extends Room<GameState> {
  maxClients = MAX_PLAYERS;
  private queues = new Map<string, PlayerInput[]>();
  private round: Round | undefined;
  /** Chaser's reported round-trip time (ms), untrusted; clamped when used. */
  private rtt = new Map<string, number>();
  private chatTimes = new Map<string, number[]>();
  /** Players who have been chaser in the current rotation cycle. */
  private chased = new Set<string>();
  /** The lobby room's practice pad, power-ups and items; empty during a round. */
  private practice = new LobbyPractice();
  /** Overridable in tests so they need not wait out the real head start. */
  protected headStartSeconds: number = TUNING.headStartSeconds;

  async onCreate() {
    // A short, readable room code instead of Colyseus's long random id.
    this.roomId = await claimRoomCode();
    this.setState(new GameState());
    this.syncLobbyPads();
    // Reachable only by room id (the share link), never listed.
    this.setPrivate(true);
    this.onMessage("setRoundLength", (client, seconds: unknown) => {
      const phase = this.state.phase;
      if (client.sessionId !== this.state.hostId || (phase !== "lobby" && phase !== "ended")) return;
      const value = clampRoundSeconds(seconds);
      if (value === this.state.roundSeconds) return;
      this.state.roundSeconds = value;
      this.announce(client, `set the round length to ${value}s`);
    });
    this.onMessage("setMap", (client, id: unknown) => {
      if (client.sessionId === this.state.hostId && this.setMap(id)) this.announce(client, `chose ${this.map.name}`);
    });
    this.onMessage("setPowerups", (client, on: unknown) => {
      const phase = this.state.phase;
      if (client.sessionId === this.state.hostId && (phase === "lobby" || phase === "ended") && typeof on === "boolean" && on !== this.state.powerups) {
        this.state.powerups = on;
        this.announce(client, `turned power-ups and items ${on ? "on" : "off"}`);
      }
    });
    this.onMessage("setOdds", (client, message: unknown) => {
      const phase = this.state.phase;
      const change = parseOddsMessage(message);
      if (client.sessionId !== this.state.hostId || !change || (phase !== "lobby" && phase !== "ended")) return;
      const before = this.oddsPercents();
      const after = setOdd(before, change.type, change.percent);
      if (PICKUP_TYPES.every((t) => after[t] === before[t])) return;
      PICKUP_TYPES.forEach((t, i) => (this.state.odds[i] = after[t]));
      this.announce(client, `set ${PICKUP_NAMES[change.type].toLowerCase()} to ${after[change.type]}%`);
    });
    this.onMessage("start", (client) => {
      if (client.sessionId === this.state.hostId) this.startRound();
    });
    this.onMessage("chat", (client, message: unknown) => this.chat(client, message));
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

  onDispose() {
    releaseRoomCode(this.roomId);
  }

  onJoin(client: Client, options?: JoinOptions) {
    const p = new Player();
    Object.assign(p, sanitizeProfile(options));
    if (!this.state.hostId) this.state.hostId = client.sessionId;
    // Mid-round joiners spectate until the next round; otherwise they stand in the lobby room.
    const midRound = this.inRoundPhase();
    if (midRound) p.role = "spectator";
    const spawn = midRound
      ? spawnState(runnerSpawn(this.map, this.clients.length - 1, this.maxClients), this.map)
      : spawnState(lobbySpawn(this.clients.length - 1, this.maxClients), LOBBY_MAP);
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
    this.chatTimes.delete(client.sessionId);
    this.practice.remove(client.sessionId);
    if (this.round) this.applyEvents(this.round.removePlayer(client.sessionId));
    if (client.sessionId === this.state.hostId) {
      // Map preserves insertion order, so the first remaining player joined earliest.
      this.state.hostId = this.state.players.keys().next().value ?? "";
    }
  }

  /** Whether a round is on (head start or running), as opposed to the lobby room. */
  private inRoundPhase() {
    const phase = this.state.phase;
    return phase === "headstart" || phase === "running";
  }

  /** Stand everyone in the lobby room, free and uncaught, once a round is over. */
  private placeInLobby() {
    let i = 0;
    const count = Math.max(this.state.players.size, 1);
    this.state.players.forEach((p) => {
      const spawn = spawnState(lobbySpawn(i++, count), LOBBY_MAP);
      for (const k of PLAYER_STATE_KEYS) p[k] = spawn[k];
      p.caught = false;
      if (p.role === "spectator") p.role = "";
      p.powerUp = "";
      p.powerUpLeft = 0;
      p.item = "";
    });
    this.practice.clear();
    this.syncLobbyPads();
  }

  /** Show the lobby's practice pad in the synced state. */
  private syncLobbyPads() {
    this.state.pads.clear();
    for (const pad of this.practice.pickups.pads) this.state.pads.push(Object.assign(new PadState(), pad));
  }

  /** Lobby practice: pads, pickups and items work as in a round, but nothing counts. */
  private stepPractice(inputs: Map<string, PlayerInput>) {
    const bodies = new Map<string, { x: number; y: number; z: number }>();
    this.state.players.forEach((p, id) => bodies.set(id, p));
    const { taken, expired, pressed } = this.practice.step(bodies);
    if (pressed) this.courseFinished(pressed);
    for (const id of expired) {
      const p = this.state.players.get(id);
      if (p) Object.assign(p, powerUpFlags(undefined));
    }
    for (const t of taken) {
      const p = this.state.players.get(t.playerId);
      if (p && !isItem(t.kind)) Object.assign(p, powerUpFlags(t.kind));
    }
    for (const e of this.practice.stepItems(inputs, this.state.players)) this.broadcastItem(e);
    this.state.players.forEach((p, id) => {
      const power = this.practice.powerUps.get(id);
      p.powerUp = power?.type ?? "";
      p.powerUpLeft = power?.left ?? 0;
      p.item = this.practice.items.get(id) ?? "";
    });
    this.syncSmokes(this.practice.smokes);
    this.practice.pickups.pads.forEach((pad, i) => {
      const out = this.state.pads[i];
      if (out) Object.assign(out, pad);
    });
  }

  private get map() {
    return getMap(this.state.mapId);
  }

  /**
   * Host picks the map, lobby screens only. The round length resets to the map's default (the host
   * can adjust it afterwards) and everyone stays in the lobby room.
   */
  private setMap(id: unknown): boolean {
    const phase = this.state.phase;
    if ((phase !== "lobby" && phase !== "ended") || !isMapId(id) || id === this.state.mapId) return false;
    this.state.mapId = id;
    this.state.roundSeconds = clampRoundSeconds(this.map.defaultRoundSeconds);
    return true;
  }

  /** The room's pickup odds as a percentage per type. */
  private oddsPercents(): OddsPercents {
    return Object.fromEntries(PICKUP_TYPES.map((t, i) => [t, this.state.odds[i] ?? 0])) as OddsPercents;
  }

  /** Tell everyone in chat what the host changed on the dashboard, e.g. "Dana set pistol to 30%". */
  private announce(client: Client, what: string) {
    this.announceFor(client.sessionId, what, "Host");
  }

  /** The course's finish button was pressed: everyone sees the burst in the presser's color, and the chat says who. */
  private courseFinished(playerId: string) {
    const p = this.state.players.get(playerId);
    if (!p) return;
    this.broadcast("courseButton", { from: playerId, color: p.color });
    this.announceFor(playerId, "reached the top!", "Someone");
  }

  private announceFor(playerId: string, what: string, fallbackName: string) {
    const nickname = this.state.players.get(playerId)?.nickname ?? fallbackName;
    this.broadcast("chat", { from: "", nickname: "", color: "#ffffff", text: `${nickname} ${what}`, spectator: false, system: true });
  }

  /** Spectators: caught runners and mid-round joiners. */
  private isSpectator(p: Player) {
    return p.caught || p.role === "spectator";
  }

  /** Route a chat line. During a round, spectator chat stays among spectators. */
  private chat(client: Client, message: unknown) {
    const sender = this.state.players.get(client.sessionId);
    const text = chatTextFromMessage(message);
    if (!sender || !text) return;
    const now = Date.now();
    const recent = (this.chatTimes.get(client.sessionId) ?? []).filter((t) => now - t < CHAT_RATE_LIMIT.windowMs);
    if (recent.length >= CHAT_RATE_LIMIT.messages) return;
    recent.push(now);
    this.chatTimes.set(client.sessionId, recent);
    const phase = this.state.phase;
    const inRound = phase === "headstart" || phase === "running";
    const players = [...this.state.players.entries()].map(([id, p]) => ({ id, spectator: this.isSpectator(p) }));
    const out = { from: client.sessionId, nickname: sender.nickname, color: sender.color, text, spectator: inRound && this.isSpectator(sender) };
    const to = new Set(chatRecipients(client.sessionId, players, inRound));
    for (const c of this.clients) if (to.has(c.sessionId)) c.send("chat", out);
  }

  /** Host starts a round from the lobby or after one ended: pick the chaser, spawn everyone. */
  private startRound() {
    const phase = this.state.phase;
    if (phase !== "lobby" && phase !== "ended") return;
    const ids = [...this.state.players.keys()];
    if (ids.length < MIN_PLAYERS) return;
    // Random first chaser, then everyone takes a turn before anyone repeats.
    const chaserId = pickChaser(ids, this.chased);
    this.round = new Round({ chaserId, runnerIds: ids.filter((id) => id !== chaserId), map: this.map, seconds: this.state.roundSeconds, headStartSeconds: this.headStartSeconds, powerups: this.state.powerups, odds: oddsToWeights(this.oddsPercents()) });
    this.state.chaserId = chaserId;
    this.state.winner = "";
    this.state.phase = this.round.phase;
    this.state.players.forEach((p, id) => {
      p.role = id === chaserId ? "chaser" : "runner";
      p.caught = false;
      p.lastRoundScore = 0;
      p.dive = 0;
      p.diveTimer = 0;
      p.slide = 0;
      p.slideTimer = 0;
      p.slideBlend = 0;
      p.slideCooldown = 0;
      p.climb = 0;
      p.ladderCooldown = 0;
      p.grapple = 0;
      p.vy = 0;
      p.stamina = TUNING.staminaMax;
      p.powerUp = "";
      p.powerUpLeft = 0;
      p.item = "";
    });
    this.practice.clear();
    this.state.pads.clear();
    this.state.smokes.clear();
    for (const pad of this.round.pickups.pads) this.state.pads.push(new PadState());
    this.syncRound();
  }

  private applyEvents(events: RoundEvent[]) {
    let ended = false;
    for (const e of events) {
      if (e.type === "caught") {
        const p = this.state.players.get(e.runnerId);
        if (p) p.caught = true;
      } else if (e.type === "shot" || e.type === "smoke" || e.type === "grapple") {
        this.broadcastItem(e);
      } else if (e.type === "ended") {
        this.state.winner = e.winner;
        this.awardScores();
        ended = true;
      }
    }
    if (this.round) this.syncRound();
    if (ended) this.placeInLobby();
  }

  /** Tell everyone an item was used, so they hear it and can draw the line; the server has already applied any stun or pull. */
  private broadcastItem(e: ItemEvent) {
    if (e.type === "shot") this.broadcast("shot", { from: e.shooterId, a: e.from, b: e.to, hit: e.hitId ?? "", wasted: e.wasted === true });
    else if (e.type === "smoke") this.broadcast("smoke", { from: e.throwerId, at: e.at });
    else this.broadcast("grapple", { from: e.playerId, a: e.from, b: e.to, hit: e.hit });
  }

  /** Mirror smoke clouds (the round's or the lobby's) into the synced state. */
  private syncSmokes(clouds: readonly SmokeCloud[]) {
    while (this.state.smokes.length > clouds.length) this.state.smokes.pop();
    clouds.forEach((c, i) => {
      const out = this.state.smokes[i] ?? this.state.smokes[this.state.smokes.push(new SmokeState()) - 1]!;
      Object.assign(out, c);
    });
  }

  /** Add this round's points to each player's running score (persists while the room is open). */
  private awardScores() {
    for (const [id, points] of scoreRound(this.round!.outcome())) {
      const p = this.state.players.get(id);
      if (!p) continue;
      p.lastRoundScore = points;
      p.score += points;
    }
    this.state.roundsPlayed += 1;
  }

  /** Copy the round's authoritative numbers into the synced state. */
  private syncRound() {
    const r = this.round!;
    this.state.phase = r.phase;
    this.state.headstartLeft = r.headstartLeft;
    this.state.timeLeft = r.timeLeft;
    for (const [id, s] of r.states) {
      const p = this.state.players.get(id);
      if (!p) continue;
      for (const k of PLAYER_STATE_KEYS) p[k] = s[k];
      const power = r.powerUps.get(id);
      p.powerUp = power?.type ?? "";
      p.powerUpLeft = power?.left ?? 0;
      p.item = r.items.get(id) ?? "";
    }
    this.syncSmokes(r.smokes);
    r.pickups.pads.forEach((pad, i) => {
      const out = this.state.pads[i];
      if (out) Object.assign(out, pad);
    });
  }

  /** Each tick consumes one queued input per player; players with no input wait (no free movement). */
  private tick() {
    const inputs = new Map<string, PlayerInput>();
    /** Ticks each consumed input waited in its queue (about one arrives per tick). */
    const waited = new Map<string, number>();
    for (const id of this.state.players.keys()) {
      const q = this.queues.get(id);
      if (!q?.length) continue;
      waited.set(id, q.length - 1);
      inputs.set(id, q.shift()!);
    }
    const round = this.round;
    const inRound = round && round.phase !== "ended";
    if (round && inRound) {
      // How far behind real time each player's screen is, to judge their shots (and the chaser's catches) as they saw them.
      const lags = new Map([...inputs.keys()].map((id) => [id, chaserViewLagMs(this.rtt.get(id) ?? 0, waited.get(id) ?? 0)]));
      const events = round.step(inputs, lags.get(round.chaserId) ?? 0, lags);
      this.applyEvents(events);
    }
    if (!this.inRoundPhase()) this.stepPractice(inputs);
    this.state.players.forEach((p, id) => {
      const input = inputs.get(id);
      if (!input) return;
      p.lastSeq = input.seq;
      if (inRound && round.has(id)) return; // the round already moved this player
      // Lobby, ended screen and spectators: free movement unless knocked down.
      const cur = createPlayerState(Object.fromEntries(PLAYER_STATE_KEYS.map((k) => [k, p[k]])) as Partial<PlayerState>);
      const next = stepPlayer(cur, p.caught || p.role === "spectator" ? { ...NO_INPUT, seq: input.seq } : input, TICK_DT, this.inRoundPhase() ? this.map : LOBBY_MAP);
      for (const k of PLAYER_STATE_KEYS) p[k] = next[k];
    });
  }
}
