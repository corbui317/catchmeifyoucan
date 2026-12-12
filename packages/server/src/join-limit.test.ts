import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { boot, type ColyseusTestServer } from "@colyseus/testing";
import { Server, matchMaker } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { GameRoom } from "./room";
import { JoinLimiter, MAX_FAILED_JOINS, COOLDOWN_MS, limitJoins } from "./join-limit";

let now = 1_000_000;
const limiter = new JoinLimiter(() => now);
let colyseus: ColyseusTestServer;
let undo: () => void;
beforeAll(async () => {
  colyseus = await boot(new Server({ transport: new WebSocketTransport() }).define("game", GameRoom), 2570);
  undo = limitJoins(limiter);
});
afterAll(async () => {
  undo();
  await colyseus.shutdown();
});

const ctx = (ip: string) => ({ ip, headers: {}, token: undefined }) as never;
const join = (id: string, ip: string) => matchMaker.controller.invokeMethod("joinById", id, { nickname: "X" }, ctx(ip));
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
});
