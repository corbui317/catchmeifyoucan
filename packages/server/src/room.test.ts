import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { boot, type ColyseusTestServer } from "@colyseus/testing";
import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { GameRoom } from "./room";
import type { GameState } from "./state";

let colyseus: ColyseusTestServer;
beforeAll(async () => {
  colyseus = await boot(new Server({ transport: new WebSocketTransport() }).define("game", GameRoom));
});
afterAll(() => colyseus.shutdown());

const hostId = (room: { state: GameState }) => room.state.hostId;

describe("rooms and lobby", () => {
  it("creator is host and others join by room id with nickname and color", async () => {
    const room = await colyseus.createRoom("game", {});
    const a = await colyseus.connectTo(room, { nickname: "Ann", color: "#4363d8", hat: "crown" });
    const b = await colyseus.connectTo(room, { nickname: "Bob", color: "#3cb44b" });
    expect(hostId(room)).toBe(a.sessionId);
    expect(room.state.players.get(b.sessionId)?.nickname).toBe("Bob");
    expect(room.state.players.get(a.sessionId)?.hat).toBe("crown");
    expect(room.state.players.size).toBe(2);
  });

  it("refuses the ninth player", async () => {
    const room = await colyseus.createRoom("game", {});
    for (let i = 0; i < 8; i++) await colyseus.connectTo(room, { nickname: `P${i}` });
    await expect(colyseus.connectTo(room, { nickname: "Late" })).rejects.toThrow();
    expect(room.state.players.size).toBe(8);
  });

  it("unknown room id is refused", async () => {
    await expect(colyseus.sdk.joinById("nope", { nickname: "X" })).rejects.toThrow();
  });

  it("promotes the next player to host when the host leaves", async () => {
    const room = await colyseus.createRoom("game", {});
    const a = await colyseus.connectTo(room, { nickname: "Ann" });
    const b = await colyseus.connectTo(room, { nickname: "Bob" });
    const c = await colyseus.connectTo(room, { nickname: "Cy" });
    await a.leave();
    await room.waitForNextPatch();
    expect(hostId(room)).toBe(b.sessionId);
    expect(room.state.players.get(b.sessionId)?.nickname).toBe("Bob");
    await b.leave();
    await room.waitForNextPatch();
    expect(hostId(room)).toBe(c.sessionId);
  });

  it("only the host can change round length, and others see it", async () => {
    const room = await colyseus.createRoom("game", {});
    const a = await colyseus.connectTo(room, { nickname: "Ann" });
    const b = await colyseus.connectTo(room, { nickname: "Bob" });
    expect(room.state.roundSeconds).toBe(180);
    b.send("setRoundLength", 60);
    await room.waitForNextMessage();
    expect(room.state.roundSeconds).toBe(180);
    a.send("setRoundLength", 300);
    await room.waitForNextMessage();
    await room.waitForNextPatch();
    expect(room.state.roundSeconds).toBe(300);
    expect(b.state.roundSeconds).toBe(300);
    a.send("setRoundLength", 99999);
    await room.waitForNextMessage();
    expect(room.state.roundSeconds).toBe(600);
  });
});
