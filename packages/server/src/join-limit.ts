import type { IncomingHttpHeaders, IncomingMessage } from "node:http";
import { ErrorCode, ServerError, matchMaker } from "@colyseus/core";

/** Wrong codes allowed per address inside the window. A few typos never reach this. */
export const MAX_FAILED_JOINS = 6;
export const FAIL_WINDOW_MS = 60_000;
export const COOLDOWN_MS = 60_000;
/** Message the start menu looks for to show "too many tries". */
export const TOO_MANY_TRIES = "too many tries, wait a moment";
/** Past this many tracked addresses, old entries are swept, at most once per window. */
const SWEEP_AT = 10_000;

/** Counts failed joins per client address and blocks an address for a cooldown once it fails too often. */
export class JoinLimiter {
  private fails = new Map<string, number[]>();
  private blockedUntil = new Map<string, number>();
  private lastSweep = -Infinity;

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
    if (recent.length >= MAX_FAILED_JOINS) {
      // The block itself is the record now; the failure list is no longer needed.
      this.blockedUntil.set(address, t + COOLDOWN_MS);
      this.fails.delete(address);
    } else {
      this.fails.set(address, recent);
    }
    // Sweeping is a full scan, so never more than once per window however many addresses are tracked.
    if (this.fails.size + this.blockedUntil.size > SWEEP_AT && t - this.lastSweep >= FAIL_WINDOW_MS) this.sweep(t);
  }

  /** Addresses tracked right now; for tests. */
  get size() {
    return this.fails.size + this.blockedUntil.size;
  }

  private sweep(t: number) {
    this.lastSweep = t;
    for (const [a, list] of this.fails) if (t - (list[list.length - 1] ?? 0) >= FAIL_WINDOW_MS) this.fails.delete(a);
    for (const [a, until] of this.blockedUntil) if (t >= until) this.blockedUntil.delete(a);
  }
}

/**
 * The address to count tries against. Only the Cloudflare tunnel can reach the server (docker-compose binds the
 * port to 127.0.0.1), and Cloudflare overwrites `cf-connecting-ip` on every request, so that header can't be forged.
 * `x-real-ip` / `x-forwarded-for`, which Colyseus prefers, are passed through untouched and are ignored here.
 */
export function clientAddress(ctx: { headers?: IncomingHttpHeaders; req?: IncomingMessage } | undefined): string {
  const cf = ctx?.headers?.["cf-connecting-ip"];
  if (typeof cf === "string" && cf) return cf;
  return ctx?.req?.socket?.remoteAddress ?? "unknown";
}

/** Matchmaker methods that take a room id, so a caller could use them to test whether a code is live. */
const TAKES_ROOM_ID = new Set(["joinById", "reconnect"]);

/** Wraps the matchmaker so attempts at a room code are limited per address. Returns an undo for tests. */
export function limitJoins(limiter: JoinLimiter = new JoinLimiter()) {
  const controller = matchMaker.controller;
  const original = controller.invokeMethod;
  controller.invokeMethod = async function (method, roomId, clientOptions, authContext) {
    if (!TAKES_ROOM_ID.has(method)) return original.call(this, method, roomId, clientOptions, authContext);
    const address = clientAddress(authContext);
    if (limiter.isBlocked(address)) throw new ServerError(429, TOO_MANY_TRIES);
    try {
      return await original.call(this, method, roomId, clientOptions, authContext);
    } catch (e) {
      // A reconnect answers differently for live and dead codes, so every failed one counts. A join counts only
      // when the room really isn't there: a full room raises the same error code and isn't a wrong guess.
      if (method === "reconnect") limiter.recordFailure(address);
      else if ((e as { code?: number }).code === ErrorCode.MATCHMAKE_INVALID_ROOM_ID && !(await matchMaker.getRoomById(roomId)))
        limiter.recordFailure(address);
      throw e;
    }
  };
  return () => {
    controller.invokeMethod = original;
  };
}
