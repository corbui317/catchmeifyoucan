import { ErrorCode, ServerError, matchMaker } from "@colyseus/core";

/** Wrong codes allowed per address inside the window. A few typos never reach this. */
export const MAX_FAILED_JOINS = 6;
export const FAIL_WINDOW_MS = 60_000;
export const COOLDOWN_MS = 60_000;
/** Message the start menu looks for to show "too many tries". */
export const TOO_MANY_TRIES = "too many tries, wait a moment";

/** Counts failed joins per client address and blocks an address for a cooldown once it fails too often. */
export class JoinLimiter {
  private fails = new Map<string, number[]>();
  private blockedUntil = new Map<string, number>();

  constructor(private now: () => number = Date.now) {}

  isBlocked(address: string): boolean {
    const until = this.blockedUntil.get(address);
    if (until === undefined) return false;
    if (this.now() >= until) {
      this.blockedUntil.delete(address);
      this.fails.delete(address);
      return false;
    }
    return true;
  }

  recordFailure(address: string) {
    const t = this.now();
    const recent = (this.fails.get(address) ?? []).filter((x) => t - x < FAIL_WINDOW_MS);
    recent.push(t);
    this.fails.set(address, recent);
    if (recent.length >= MAX_FAILED_JOINS) this.blockedUntil.set(address, t + COOLDOWN_MS);
    if (this.fails.size > 10_000) this.sweep(t);
  }

  private sweep(t: number) {
    for (const [a, list] of this.fails) if (!this.blockedUntil.has(a) && t - (list[list.length - 1] ?? 0) >= FAIL_WINDOW_MS) this.fails.delete(a);
    for (const [a, until] of this.blockedUntil) if (t >= until) this.blockedUntil.delete(a);
  }
}

/** Wraps the matchmaker so join-by-code attempts are limited per address. Returns an undo for tests. */
export function limitJoins(limiter: JoinLimiter = new JoinLimiter()) {
  const controller = matchMaker.controller;
  const original = controller.invokeMethod;
  controller.invokeMethod = async function (method, roomName, clientOptions, authContext) {
    if (method !== "joinById") return original.call(this, method, roomName, clientOptions, authContext);
    const address = String(authContext?.ip ?? "unknown");
    if (limiter.isBlocked(address)) throw new ServerError(429, TOO_MANY_TRIES);
    try {
      return await original.call(this, method, roomName, clientOptions, authContext);
    } catch (e) {
      if ((e as { code?: number }).code === ErrorCode.MATCHMAKE_INVALID_ROOM_ID) limiter.recordFailure(address);
      throw e;
    }
  };
  return () => {
    controller.invokeMethod = original;
  };
}
