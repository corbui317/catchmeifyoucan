import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { boot, type ColyseusTestServer } from "@colyseus/testing";
import { Server, matchMaker } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { GameRoom } from "./room";
import { JoinLimiter, MAX_FAILED_JOINS, MAX_CREATES, COOLDOWN_MS, FAIL_WINDOW_MS, addressKey, clientAddress, limitJoins } from "./join-limit";

let now = 1_000_000;
const limiter = new JoinLimiter(() => now);
const creates = new JoinLimiter(() => now, { max: MAX_CREATES, windowMs: FAIL_WINDOW_MS, cooldownMs: COOLDOWN_MS });
/** Low cap on live rooms so the test can reach it without making a hundred. */
const MAX_ROOMS_IN_TEST = 30;
let colyseus: ColyseusTestServer;
let undo: () => void;
beforeAll(async () => {
  colyseus = await boot(new Server({ transport: new WebSocketTransport() }).define("game", GameRoom), 2570);
  undo = limitJoins(limiter, creates, MAX_ROOMS_IN_TEST);
});
afterAll(async () => {
  undo();
  await colyseus.shutdown();
});

/** What Colyseus hands the matchmaker for a request that came through the Cloudflare tunnel. */
const ctx = (ip: string, extra: Record<string, string> = {}) =>
  ({ ip: extra["x-real-ip"] ?? ip, headers: { "cf-connecting-ip": ip, ...extra }, token: undefined, req: { socket: { remoteAddress: "172.18.0.3" } } }) as never;
const join = (id: string, ip: string, extra?: Record<string, string>) =>
  matchMaker.controller.invokeMethod("joinById", id, { nickname: "X" }, ctx(ip, extra));
const create = (ip: string) => matchMaker.controller.invokeMethod("create", "game", { nickname: "X" }, ctx(ip));
const reconnect = (id: string, ip: string) => matchMaker.controller.invokeMethod("reconnect", id, {}, ctx(ip));
const wrong = async (ip: string, n: number) => {
  for (let i = 0; i < n; i++) await expect(join("ABCDEF", ip)).rejects.toThrow();
};

describe("wrong-code limit", () => {
  it("never blocks a few mistypes", async () => {
    const room = await colyseus.createRoom("game", {});
    await wrong("1.1.1.1", 3);
    await expect(join(room.roomId, "1.1.1.1")).resolves.toBeTruthy();
  });

  it("refuses everything, even a correct code, after too many wrong ones; other addresses are fine", async () => {
    const room = await colyseus.createRoom("game", {});
    await wrong("2.2.2.2", MAX_FAILED_JOINS);
    await expect(join(room.roomId, "2.2.2.2")).rejects.toThrow(/too many tries/);
    await expect(join(room.roomId, "3.3.3.3")).resolves.toBeTruthy();
  });

  it("lets a correct code in again once the cooldown ends", async () => {
    const room = await colyseus.createRoom("game", {});
    await wrong("4.4.4.4", MAX_FAILED_JOINS);
    await expect(join(room.roomId, "4.4.4.4")).rejects.toThrow(/too many tries/);
    now += COOLDOWN_MS + 1;
    await expect(join(room.roomId, "4.4.4.4")).resolves.toBeTruthy();
  });

  it("ignores a forged x-real-ip header: the tunnel's address is what counts", async () => {
    const room = await colyseus.createRoom("game", {});
    for (let i = 0; i < MAX_FAILED_JOINS; i++)
      await expect(join("ABCDEF", "5.5.5.5", { "x-real-ip": `10.0.0.${i}` })).rejects.toThrow();
    await expect(join(room.roomId, "5.5.5.5", { "x-real-ip": "10.9.9.9" })).rejects.toThrow(/too many tries/);
  });

  it("counts reconnect attempts, so they can't be used to find live codes", async () => {
    const room = await colyseus.createRoom("game", {});
    for (let i = 0; i < MAX_FAILED_JOINS / 2; i++) {
      await expect(reconnect("ABCDEF", "6.6.6.6")).rejects.toThrow();
      await expect(reconnect(room.roomId, "6.6.6.6")).rejects.toThrow();
    }
    await expect(reconnect(room.roomId, "6.6.6.6")).rejects.toThrow(/too many tries/);
  });

  it("doesn't count trying to join a full room as a wrong code", async () => {
    const room = await colyseus.createRoom("game", {});
    await room.lock();
    for (let i = 0; i < MAX_FAILED_JOINS + 2; i++) await expect(join(room.roomId, "7.7.7.7")).rejects.toThrow(/locked/);
    await room.unlock();
    await expect(join(room.roomId, "7.7.7.7")).resolves.toBeTruthy();
  });
});

describe("room creation limit", () => {
  it("lets one address host a few rooms, then refuses for a cooldown; other addresses are fine", async () => {
    for (let i = 0; i < MAX_CREATES; i++) await expect(create("20.0.0.1")).resolves.toBeTruthy();
    await expect(create("20.0.0.1")).rejects.toThrow(/too many tries/);
    await expect(create("20.0.0.2")).resolves.toBeTruthy();
    now += COOLDOWN_MS + 1;
    await expect(create("20.0.0.1")).resolves.toBeTruthy();
  });

  it("counts a whole IPv6 /64 as one address", async () => {
    for (let i = 0; i < MAX_CREATES; i++) await expect(create(`2001:db8:1:2::${i + 1}`)).resolves.toBeTruthy();
    await expect(create("2001:db8:1:2:ffff::9")).rejects.toThrow(/too many tries/);
  });

  it("refuses joinOrCreate and join, which would make rooms without the limit", async () => {
    for (const method of ["joinOrCreate", "join"])
      await expect(matchMaker.controller.invokeMethod(method, "game", {}, ctx("21.0.0.1"))).rejects.toThrow(/invalid method/);
  });

  it("says the server is full once the room cap is reached", async () => {
    let i = 0;
    while (matchMaker.stats.local.roomCount < MAX_ROOMS_IN_TEST) await colyseus.createRoom("game", {}), i++;
    await expect(create("22.0.0.1")).rejects.toThrow(/server is full/);
    expect(i).toBeGreaterThan(0);
  });
});

describe("addressKey", () => {
  it("keeps IPv4, unwraps IPv4-mapped IPv6 and cuts IPv6 to its /64", () => {
    expect(addressKey("8.8.8.8")).toBe("8.8.8.8");
    expect(addressKey("::ffff:8.8.8.8")).toBe("8.8.8.8");
    expect(addressKey("2001:db8:1:2::1")).toBe("2001:db8:1:2::/64");
    expect(addressKey("2001:0DB8:0001:0002:aaaa:bbbb:cccc:dddd")).toBe("2001:db8:1:2::/64");
    expect(addressKey("2001:db8::1")).toBe("2001:db8:0:0::/64");
  });
});

describe("clientAddress", () => {
  it("uses Cloudflare's header, else the socket, never x-real-ip or x-forwarded-for", () => {
    const req = { socket: { remoteAddress: "172.18.0.3" } } as never;
    expect(clientAddress({ headers: { "cf-connecting-ip": "8.8.8.8", "x-real-ip": "1.2.3.4" }, req })).toBe("8.8.8.8");
    expect(clientAddress({ headers: { "x-real-ip": "1.2.3.4", "x-forwarded-for": "1.2.3.4" }, req })).toBe("172.18.0.3");
  });
});

describe("JoinLimiter sweep", () => {
  it("drops stale addresses once there are many, and scans at most once per window", () => {
    let t = 0;
    const l = new JoinLimiter(() => t);
    for (let i = 0; i <= 10_000; i++) l.recordFailure(`a${i}`);
    t += FAIL_WINDOW_MS;
    l.recordFailure("fresh");
    expect(l.size).toBe(1);
    // Many new addresses right after a sweep don't trigger another scan until a window passes.
    for (let i = 0; i <= 10_000; i++) l.recordFailure(`b${i}`);
    expect(l.size).toBe(10_002);
  });
});
