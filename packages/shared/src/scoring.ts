import type { RoundWinner } from "./round";

/** Points rules, in one place so they are easy to tune in playtests. */
export const SCORING = {
  /** Chaser points per runner caught. */
  chaserPerCatch: 1,
  /** Chaser bonus for catching every runner. */
  chaserCatchAllBonus: 3,
  /** Runner points per full interval survived. */
  runnerIntervalSeconds: 30,
  runnerPerInterval: 1,
  /** Runner bonus for lasting the whole round. */
  runnerFullRoundBonus: 3,
} as const;

export interface RunnerOutcome {
  id: string;
  /** Seconds survived since the head start ended (until caught, or the round ended). */
  survivedSeconds: number;
  caught: boolean;
}

export interface RoundOutcome {
  winner: RoundWinner;
  chaserId: string;
  /** Runners still in the round at the end or caught; disconnected runners are not listed. */
  runners: RunnerOutcome[];
  /** Catches the chaser made, including runners who were caught and then left. Defaults to caught `runners`. */
  catches?: number;
  /**
   * Whether the chaser caught every runner (earns the bonus). Defaults to a chaser win with a catch;
   * a round that ended because the last free runner disconnected is a chaser win but not this.
   */
  caughtEveryone?: boolean;
}

/** Chaser points: per catch, plus a bonus when the chaser caught everyone. */
export function chaserPoints(catches: number, caughtEveryone: boolean): number {
  return catches * SCORING.chaserPerCatch + (caughtEveryone ? SCORING.chaserCatchAllBonus : 0);
}

/** Runner points: per full interval survived, plus a bonus for lasting the whole round. */
export function runnerPoints(survivedSeconds: number, lastedWholeRound: boolean): number {
  const intervals = Math.floor(Math.max(0, survivedSeconds) / SCORING.runnerIntervalSeconds + 1e-9);
  return intervals * SCORING.runnerPerInterval + (lastedWholeRound ? SCORING.runnerFullRoundBonus : 0);
}

/** Points each player earned this round. A round the chaser abandoned scores nothing. */
export function scoreRound(o: RoundOutcome): Map<string, number> {
  const out = new Map<string, number>();
  if (o.winner === "none") return out;
  const catches = o.catches ?? o.runners.filter((r) => r.caught).length;
  out.set(o.chaserId, chaserPoints(catches, o.caughtEveryone ?? (o.winner === "chaser" && catches > 0)));
  for (const r of o.runners) out.set(r.id, runnerPoints(r.survivedSeconds, o.winner === "runners" && !r.caught));
  return out;
}

/**
 * Next chaser: everyone takes a turn before anyone repeats. `chased` holds who has already been
 * chaser this cycle (mutated). The first pick of a cycle is random, the rest follow join order.
 */
export function pickChaser(ids: string[], chased: Set<string>, random: () => number = Math.random): string {
  for (const id of [...chased]) if (!ids.includes(id)) chased.delete(id);
  let pool = ids.filter((id) => !chased.has(id));
  if (pool.length === 0) {
    chased.clear();
    pool = ids;
  }
  const id = chased.size === 0 ? pool[Math.floor(random() * pool.length)]! : pool[0]!;
  chased.add(id);
  return id;
}
