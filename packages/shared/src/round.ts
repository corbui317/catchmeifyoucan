import { TICK_DT, TUNING } from "./config";
import type { RoundOutcome } from "./scoring";
import { MAP_1, runnerSpawn, type MapDef } from "./map";
import { DEFAULT_ODDS, POWER_UP_SECONDS, PickupField, padSites, type PickupOdds, type PowerUpType } from "./pickups";
import {
  NO_INPUT, PLAYER_RADIUS, createPlayerState, spawnState, stepPlayer,
  type PlayerInput, type PlayerState,
} from "./sim";

export type RoundPhase = "headstart" | "running" | "ended";
/** Who won: the chaser, the surviving runners, or nobody (chaser left). */
export type RoundWinner = "chaser" | "runners" | "none";

export type RoundEvent =
  | { type: "started" }
  | { type: "caught"; runnerId: string }
  | { type: "removed"; playerId: string }
  | { type: "pickup"; playerId: string; padIndex: number; power: PowerUpType }
  | { type: "ended"; winner: RoundWinner };

interface Pos {
  x: number;
  y: number;
  z: number;
}

/** Whether two players touch, with the chaser's forgiveness margin. */
export function touching(a: Pos, b: Pos): boolean {
  const reach = PLAYER_RADIUS * 2 + TUNING.catchMargin;
  return Math.hypot(a.x - b.x, a.z - b.z) <= reach && Math.abs(a.y - b.y) <= TUNING.catchHeight;
}

/**
 * How far in the past the runners were, as the chaser saw them, when the server processes the chaser's
 * input: the runners' state took half a round trip to reach the chaser and was drawn
 * `interpolationDelayMs` late; the chaser's input then took the other half to come back and waited
 * `queuedTicks` ticks in the server's input queue. Uncapped; `lagTicksFor` applies the cap.
 */
export function chaserViewLagMs(rttMs: number, queuedTicks = 0): number {
  const rtt = Number.isFinite(rttMs) ? Math.max(0, rttMs) : 0;
  return rtt + TUNING.interpolationDelayMs + Math.max(0, queuedTicks) * TICK_DT * 1000;
}

/** Ticks to rewind for a chaser seeing `lagMs` into the past, capped. */
export function lagTicksFor(lagMs: number): number {
  const ms = Math.min(TUNING.lagCompCapMs, Math.max(0, Number.isFinite(lagMs) ? lagMs : 0));
  return Math.round(ms / (TICK_DT * 1000));
}

/** Recent runner positions per tick, so a catch can be judged against what the chaser saw. */
export class PositionHistory {
  private frames: Map<string, Pos>[] = [];
  private readonly max = lagTicksFor(TUNING.lagCompCapMs) + 2;

  /** Record this tick's positions (call once per tick, after movement). */
  record(positions: Map<string, Pos>) {
    this.frames.push(new Map([...positions].map(([id, p]) => [id, { x: p.x, y: p.y, z: p.z }])));
    if (this.frames.length > this.max) this.frames.shift();
  }

  /** Position of `id` `ticksAgo` ticks before the latest record (clamped to the oldest kept). */
  at(id: string, ticksAgo: number): Pos | undefined {
    const i = Math.max(0, this.frames.length - 1 - ticksAgo);
    return this.frames[i]?.get(id);
  }
}

/**
 * Runners the chaser touches now, or touched where the chaser saw them `lagTicks` ago.
 * Counting either favors the chaser, as designed.
 */
export function detectCatches(
  chaser: Pos,
  runners: Map<string, Pos>,
  history: PositionHistory,
  lagTicks: number,
): string[] {
  const out: string[] = [];
  for (const [id, now] of runners) {
    const past = history.at(id, lagTicks);
    if (touching(chaser, now) || (past && touching(chaser, past))) out.push(id);
  }
  return out;
}

export interface RoundOptions {
  chaserId: string;
  runnerIds: string[];
  /** Round length in seconds, counted after the head start. */
  seconds: number;
  /** Head start length; defaults to TUNING.headStartSeconds. */
  headStartSeconds?: number;
  map?: MapDef;
  /** Whether the map's pickup pads exist this round. Defaults to on. */
  powerups?: boolean;
  /** Relative chances for what a pad rolls; defaults to DEFAULT_ODDS. */
  odds?: PickupOdds;
  /** Random source for pad rolls (tests pass a fixed one). */
  rng?: () => number;
}

/** A power-up a player holds: its type and the seconds it has left. */
/** The sim flags a power-up switches on (all others off, since a player holds one at a time). */
function effectsOf(kind: PowerUpType | undefined) {
  return { doubleJump: kind === "doubleJump" ? 1 : 0, glide: kind === "glide" ? 1 : 0, invulnerable: kind === "invulnerable" ? 1 : 0 };
}

export interface ActivePowerUp {
  type: PowerUpType;
  left: number;
}

/**
 * One round of tag, advanced by fixed ticks. Owns the authoritative state of everyone in the round.
 * Phases: head start (chaser frozen) -> running (timer counts down) -> ended.
 */
export class Round {
  phase: RoundPhase = "headstart";
  winner: RoundWinner | undefined;
  headstartLeft: number;
  timeLeft: number;
  readonly chaserId: string;
  readonly states = new Map<string, PlayerState>();
  readonly caught = new Set<string>();
  private readonly runners = new Set<string>();
  /** Seconds of running time elapsed (head start excluded), and when each runner was caught. */
  private elapsed = 0;
  private readonly caughtAt = new Map<string, number>();
  /** Catches made this round; kept when a caught runner disconnects. */
  private catches = 0;
  /** True only when the round ended because the chaser caught the last free runner. */
  private caughtEveryone = false;
  private readonly history = new PositionHistory();
  private readonly map: MapDef;
  /** The map's pickup pads (none when power-ups are switched off). */
  readonly pickups: PickupField;
  /** Each player's active power-up; at most one each. */
  readonly powerUps = new Map<string, ActivePowerUp>();

  constructor(opts: RoundOptions) {
    this.map = opts.map ?? MAP_1;
    this.pickups = new PickupField(opts.powerups === false ? [] : padSites(this.map), opts.odds ?? DEFAULT_ODDS, opts.rng);
    this.chaserId = opts.chaserId;
    this.timeLeft = opts.seconds;
    this.headstartLeft = opts.headStartSeconds ?? TUNING.headStartSeconds;
    this.states.set(opts.chaserId, { ...spawnState(this.map.chaserSpawn, this.map), speedMul: TUNING.chaserSpeedMultiplier });
    opts.runnerIds.forEach((id, i) => {
      this.runners.add(id);
      this.states.set(id, spawnState(runnerSpawn(this.map, i, opts.runnerIds.length), this.map));
    });
  }

  get alive(): string[] {
    return [...this.runners].filter((id) => !this.caught.has(id));
  }

  /**
   * Whether a player is invulnerable right now. A runner who is can't be caught (or hit by a pistol);
   * a chaser who is can't be stunned by one. The pistol rules should ask this.
   */
  isInvulnerable(id: string): boolean {
    return (this.states.get(id)?.invulnerable ?? 0) > 0;
  }

  has(id: string): boolean {
    return this.states.has(id);
  }

  /**
   * Advance one tick. `inputs` holds each player's input for this tick (absent = waiting).
   * Frozen (chaser during head start) and caught players ignore their input. `chaserLagMs` is how
   * far behind real time the chaser's screen is, for lag compensation.
   */
  step(inputs: Map<string, PlayerInput>, chaserLagMs = 0): RoundEvent[] {
    const events: RoundEvent[] = [];
    if (this.phase === "ended") return events;

    for (const [id, state] of this.states) {
      const input = inputs.get(id);
      if (!input) continue;
      const frozen = (this.phase === "headstart" && id === this.chaserId) || this.caught.has(id);
      this.states.set(id, stepPlayer(state, frozen ? { ...NO_INPUT, seq: input.seq } : input, TICK_DT, this.map));
    }
    this.history.record(this.runnerPositions(this.alive));
    this.stepPickups(events);

    if (this.phase === "headstart") {
      this.headstartLeft = Math.max(0, this.headstartLeft - TICK_DT);
      if (this.headstartLeft <= 1e-9) {
        this.phase = "running";
        events.push({ type: "started" });
      }
      return events;
    }

    const chaser = this.states.get(this.chaserId)!;
    const hits = detectCatches(chaser, this.runnerPositions(this.alive.filter((id) => !this.isInvulnerable(id))), this.history, lagTicksFor(chaserLagMs));
    this.elapsed += TICK_DT;
    for (const id of hits) {
      this.caught.add(id);
      const down = this.states.get(id);
      if (down?.climb) this.states.set(id, { ...down, climb: 0 }); // knocked off a ladder
      this.caughtAt.set(id, this.elapsed);
      this.clearPowerUp(id);
      this.catches++;
      events.push({ type: "caught", runnerId: id });
    }
    this.timeLeft = Math.max(0, this.timeLeft - TICK_DT);
    if (this.alive.length === 0) {
      this.caughtEveryone = true;
      this.end("chaser", events);
    } else if (this.timeLeft <= 1e-9) this.end("runners", events);
    return events;
  }

  /** What happened this round, for scoring. Runners who disconnected are left out. */
  outcome(): RoundOutcome {
    return {
      winner: this.winner ?? "none",
      chaserId: this.chaserId,
      catches: this.catches,
      caughtEveryone: this.caughtEveryone,
      runners: [...this.runners].map((id) => ({
        id,
        caught: this.caught.has(id),
        survivedSeconds: this.caughtAt.get(id) ?? this.elapsed,
      })),
    };
  }

  /**
   * A player disconnected. The chaser leaving ends the round with no winner; a runner is just removed,
   * and the chaser keeps any catch already made on them. If the last free runner leaves after a catch,
   * the chaser wins, but without the catch-everyone bonus.
   */
  removePlayer(id: string): RoundEvent[] {
    const events: RoundEvent[] = [];
    if (this.phase === "ended" || !this.states.has(id)) return events;
    this.states.delete(id);
    events.push({ type: "removed", playerId: id });
    if (id === this.chaserId) {
      this.end("none", events);
      return events;
    }
    this.powerUps.delete(id);
    this.runners.delete(id);
    this.caught.delete(id);
    this.caughtAt.delete(id);
    if (this.alive.length === 0) this.end(this.catches > 0 ? "chaser" : "none", events);
    return events;
  }

  private end(winner: RoundWinner, events: RoundEvent[]) {
    this.phase = "ended";
    for (const id of [...this.powerUps.keys()]) this.clearPowerUp(id);
    this.pickups.reset();
    this.winner = winner;
    events.push({ type: "ended", winner });
  }

  /** Tick power-up timers and refills, then hand pads to the players touching them. Caught runners can't pick up. */
  private stepPickups(events: RoundEvent[]) {
    for (const [id, p] of [...this.powerUps]) {
      p.left -= TICK_DT;
      if (p.left <= 1e-9) this.clearPowerUp(id);
    }
    this.pickups.step(TICK_DT);
    const bodies = new Map<string, PlayerState>();
    for (const [id, st] of this.states) if (!this.caught.has(id)) bodies.set(id, st);
    for (const taken of this.pickups.collect(bodies)) {
      this.powerUps.set(taken.playerId, { type: taken.kind, left: POWER_UP_SECONDS[taken.kind] });
      Object.assign(this.states.get(taken.playerId)!, effectsOf(taken.kind));
      events.push({ type: "pickup", playerId: taken.playerId, padIndex: taken.padIndex, power: taken.kind });
    }
  }

  /** Drop a player's power-up and the effect it gave. */
  private clearPowerUp(id: string) {
    this.powerUps.delete(id);
    const st = this.states.get(id);
    if (st) Object.assign(st, effectsOf(undefined));
  }

  private runnerPositions(ids: string[]): Map<string, PlayerState> {
    return new Map(ids.map((id) => [id, this.states.get(id) ?? createPlayerState()]));
  }
}
