import type { IncomingHttpHeaders, IncomingMessage } from "node:http";
import { isIPv6 } from "node:net";
import { ErrorCode, ServerError, matchMaker } from "@colyseus/core";

/** Wrong codes allowed per address inside the window. A few typos never reach this. */
export const MAX_FAILED_JOINS = 6;
export const FAIL_WINDOW_MS = 60_000;
export const COOLDOWN_MS = 60_000;
/** Message the start menu looks for to show "too many tries". */
export const TOO_MANY_TRIES = "too many tries, wait a moment";
/** Rooms one address may create inside the window; a group of friends needs one. */
export const MAX_CREATES = 5;
/** Live rooms the server holds at most; past this, Host game answers "server is full". */
export const MAX_ROOMS = 100;
export const SERVER_FULL = "server is full, try again later";
/** Past this many tracked addresses, old entries are swept, at most once per window. */
const SWEEP_AT = 10_000;

export interface LimiterRules {
  max: number;
  windowMs: number;
  cooldownMs: number;
}
const WRONG_CODE_RULES: LimiterRules = { max: MAX_FAILED_JOINS, windowMs: FAIL_WINDOW_MS, cooldownMs: COOLDOWN_MS };
const CREATE_RULES: LimiterRules = { max: MAX_CREATES, windowMs: FAIL_WINDOW_MS, cooldownMs: COOLDOWN_MS };

/** Counts events (wrong codes, rooms created) per client address and blocks an address for a cooldown once it has too many. */
export class JoinLimiter {
  private fails = new Map<string, number[]>();
  private blockedUntil = new Map<string, number>();
  private lastSweep = -Infinity;

  constructor(
    private now: () => number = Date.now,
    private rules: LimiterRules = WRONG_CODE_RULES,
  ) {}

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
    const recent = (this.fails.get(address) ?? []).filter((x) => t - x < this.rules.windowMs);
    recent.push(t);
    if (recent.length >= this.rules.max) {
      // The block itself is the record now; the failure list is no longer needed.
      this.blockedUntil.set(address, t + this.rules.cooldownMs);
      this.fails.delete(address);
    } else {
      this.fails.set(address, recent);
    }
    // Sweeping is a full scan, so never more than once per window however many addresses are tracked.
    if (this.fails.size + this.blockedUntil.size > SWEEP_AT && t - this.lastSweep >= this.rules.windowMs) this.sweep(t);
  }

  /** Addresses tracked right now; for tests. */
  get size() {
    return this.fails.size + this.blockedUntil.size;
  }

  private sweep(t: number) {
    this.lastSweep = t;
    for (const [a, list] of this.fails) if (t - (list[list.length - 1] ?? 0) >= this.rules.windowMs) this.fails.delete(a);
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
  if (typeof cf === "string" && cf) return addressKey(cf);
  return addressKey(ctx?.req?.socket?.remoteAddress ?? "unknown");
}

/**
 * One key per person rather than per address: an IPv6 host normally owns a whole /64 (2^64 addresses), so IPv6
 * addresses are counted by their first four groups. IPv4-mapped IPv6 (`::ffff:1.2.3.4`) counts as the IPv4 address.
 */
export function addressKey(ip: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1]!;
  if (!isIPv6(ip)) return ip;
  const [head = "", tail = ""] = ip.toLowerCase().split("::");
  const left = head ? head.split(":") : [];
  const right = ip.includes("::") ? (tail ? tail.split(":") : []) : [];
  const groups = [...left, ...Array<string>(8 - left.length - right.length).fill("0"), ...right];
  return `${groups.slice(0, 4).map((g) => Number.parseInt(g, 16).toString(16)).join(":")}::/64`;
}

/** Only the machine itself can connect from loopback (docker-compose binds the port to 127.0.0.1); local tests make many rooms. */
const LOOPBACK = new Set(["127.0.0.1", addressKey("::1")]);
const isLoopback = (address: string) => LOOPBACK.has(address);

/** Matchmaker methods that take a room id, so a caller could use them to test whether a code is live. */
const TAKES_ROOM_ID = new Set(["joinById", "reconnect"]);

/**
 * Wraps the matchmaker so attempts at a room code are limited per address, and so are new rooms, with a cap on
 * live rooms overall. Each room ticks for its 15 s seat reservation even if nobody connects, so unlimited creates
 * would let anyone flood the server. Returns an undo for tests.
 */
export function limitJoins(limiter: JoinLimiter = new JoinLimiter(), creates: JoinLimiter = new JoinLimiter(Date.now, CREATE_RULES), maxRooms = MAX_ROOMS) {
  const controller = matchMaker.controller;
  const original = controller.invokeMethod;
  const exposed = controller.exposedMethods;
  // The client only hosts (create) and joins by code; joinOrCreate and join would be unlimited ways to make rooms.
  controller.exposedMethods = ["create", "joinById", "reconnect"];
  controller.invokeMethod = async function (method, roomId, clientOptions, authContext) {
    if (method === "create") {
      const address = clientAddress(authContext);
      if (!isLoopback(address)) {
        if (creates.isBlocked(address)) throw new ServerError(429, TOO_MANY_TRIES);
        creates.recordFailure(address);
      }
      if (matchMaker.stats.local.roomCount >= maxRooms) throw new ServerError(503, SERVER_FULL);
    }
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
    controller.exposedMethods = exposed;
  };
}
