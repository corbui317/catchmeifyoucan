import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { boot, type ColyseusTestServer } from "@colyseus/testing";
import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { COURSE_BUTTON, LOBBY_MAP, MAP_1, MAP_2, MAPS, PICKUP_TYPES, groundHeight, isRoomCode, normalizeRoomCode, padSites, type MapDef } from "@catchme/shared";
import { GameRoom, claimRoomCode, releaseRoomCode } from "./room";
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

  it("hosting returns a 6-letter code and joining by it in lower case works", async () => {
    const room = await colyseus.createRoom("game", {});
    expect(isRoomCode(room.roomId)).toBe(true);
    await colyseus.connectTo(room, { nickname: "Ann" });
    const guest = await colyseus.sdk.joinById(normalizeRoomCode(room.roomId.toLowerCase())!, { nickname: "Bob" });
    expect(guest.roomId).toBe(room.roomId);
    expect(room.state.players.size).toBe(2);
  });

  it("an unknown code fails", async () => {
    await expect(colyseus.sdk.joinById("ABCDEF", { nickname: "X" })).rejects.toThrow();
  });

  it("never hands out a code another room holds, and fails loudly when no free code turns up", async () => {
    const first = await claimRoomCode(() => "BBBBBB");
    expect(first).toBe("BBBBBB");
    await expect(claimRoomCode(() => "BBBBBB")).rejects.toThrow(/free room code/);
    releaseRoomCode("BBBBBB");
    await expect(claimRoomCode(() => "BBBBBB")).resolves.toBe("BBBBBB");
    releaseRoomCode("BBBBBB");
  });

  it("frees a room's code when the room closes", async () => {
    const room = await colyseus.createRoom("game", {});
    const code = room.roomId;
    await room.disconnect();
    await expect(claimRoomCode(() => code)).resolves.toBe(code);
    releaseRoomCode(code);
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

  it("host picks the map in the lobby; it resets round length and is host-only", async () => {
    const maps = MAPS as Record<string, MapDef>;
    maps.maptest = { ...MAP_1, id: "maptest", defaultRoundSeconds: 300 };
    try {
      const room = await colyseus.createRoom("game", {});
      const a = await colyseus.connectTo(room, { nickname: "Ann" });
      const b = await colyseus.connectTo(room, { nickname: "Bob" });
      expect(room.state.mapId).toBe("map1");
      b.send("setMap", "maptest");
      await room.waitForNextMessage();
      await room.waitForNextPatch();
      expect(room.state.mapId).toBe("map1");
      a.send("setMap", "nonsense");
      await room.waitForNextMessage();
      await room.waitForNextPatch();
      expect(room.state.mapId).toBe("map1");
      a.send("setRoundLength", 90);
      await room.waitForNextMessage();
      await room.waitForNextPatch();
      a.send("setMap", "maptest");
      await room.waitForNextMessage();
      await room.waitForNextPatch();
      expect(room.state.mapId).toBe("maptest");
      expect(room.state.roundSeconds).toBe(300);
      a.send("setRoundLength", 120);
      await room.waitForNextMessage();
      await room.waitForNextPatch();
      expect(room.state.roundSeconds).toBe(120);
      a.send("setMap", "map1");
      await room.waitForNextMessage();
      await room.waitForNextPatch();
      expect(room.state.roundSeconds).toBe(180);
    } finally {
      delete maps.maptest;
    }
  });

  it("ignores map changes once a round has started", async () => {
    const maps = MAPS as Record<string, MapDef>;
    maps.maptest = { ...MAP_1, id: "maptest", defaultRoundSeconds: 300 };
    try {
      const room = (await colyseus.createRoom("game", {})) as Tweakable;
      room.headStartSeconds = 0.1;
      const a = await colyseus.connectTo(room, { nickname: "Ann" });
      await colyseus.connectTo(room, { nickname: "Bob" });
      a.send("start");
      await until(() => room.state.phase !== "lobby");
      a.send("setMap", "maptest");
      await room.waitForNextMessage();
      expect(room.state.mapId).toBe("map1");
    } finally {
      delete maps.maptest;
    }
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

type Tweakable = GameRoom & { headStartSeconds: number };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(cond: () => boolean, ms = 3000) {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error("timed out waiting for condition");
    await sleep(20);
  }
}

async function roundRoom(n: number, headStart = 0.1) {
  const room = (await colyseus.createRoom("game", {})) as unknown as Tweakable & { state: GameState };
  room.headStartSeconds = headStart;
  const clients = [];
  for (let i = 0; i < n; i++) clients.push(await colyseus.connectTo(room, { nickname: `P${i}` }));
  return { room, clients };
}

describe("course finish button", () => {
  it("a press broadcasts the event to everyone and announces it in chat, then waits out the cooldown", async () => {
    const { room, clients } = await roundRoom(2, 5);
    const events: { from: string; color: string }[][] = [[], []];
    const lines: string[] = [];
    clients.forEach((c, i) => c.onMessage("courseButton", (m: { from: string; color: string }) => events[i]!.push(m)));
    clients[1]!.onMessage("chat", (m: { text: string; system?: boolean }) => m.system && lines.push(m.text));
    const p = room.state.players.get(clients[1]!.sessionId)!;
    Object.assign(p, { x: COURSE_BUTTON.x, y: COURSE_BUTTON.y, z: COURSE_BUTTON.z });
    await until(() => events[0]!.length > 0 && events[1]!.length > 0 && lines.length > 0);
    expect(events[0]![0]).toEqual({ from: clients[1]!.sessionId, color: p.color });
    expect(lines).toEqual(["P1 reached the top!"]);
    await sleep(500);
    expect(events[0]).toHaveLength(1); // still down
  });
});

describe("round loop", () => {
  it("only the host can start, needing two players", async () => {
    const { room, clients } = await roundRoom(1);
    clients[0]!.send("start");
    await sleep(100);
    expect(room.state.phase).toBe("lobby");
    const b = await colyseus.connectTo(room, { nickname: "B" });
    b.send("start");
    await sleep(100);
    expect(room.state.phase).toBe("lobby");
    clients[0]!.send("start");
    await until(() => room.state.phase !== "lobby");
    expect(room.state.phase).toBe("headstart");
  });

  it("picks one chaser (with the speed bonus, in the center) and spreads runners out", async () => {
    const { room, clients } = await roundRoom(4, 5);
    clients[0]!.send("start");
    await until(() => room.state.phase === "headstart");
    const chaser = room.state.players.get(room.state.chaserId)!;
    expect(chaser.role).toBe("chaser");
    expect(chaser.speedMul).toBeCloseTo(1.1);
    expect(Math.hypot(chaser.x, chaser.z)).toBeLessThan(1);
    const runners = [...room.state.players.values()].filter((p) => p.role === "runner");
    expect(runners).toHaveLength(3);
    for (const r of runners) expect(Math.hypot(r.x, r.z)).toBeGreaterThan(10);
    expect(room.state.headstartLeft).toBeGreaterThan(0);
  });

  it("the head start ends and the timer starts running", async () => {
    const { room, clients } = await roundRoom(2, 0.1);
    clients[0]!.send("start");
    await until(() => room.state.phase === "running");
    const t = room.state.timeLeft;
    await sleep(200);
    expect(room.state.timeLeft).toBeLessThan(t);
  });

  it("the chaser disconnecting ends the round with no winner", async () => {
    const { room, clients } = await roundRoom(3, 0.1);
    clients[0]!.send("start");
    await until(() => room.state.phase === "running");
    const chaser = clients.find((c) => c.sessionId === room.state.chaserId)!;
    await chaser.leave();
    await until(() => room.state.phase === "ended");
    expect(room.state.winner).toBe("none");
  });

  it("a runner disconnecting is removed and the round goes on", async () => {
    const { room, clients } = await roundRoom(3, 0.1);
    clients[0]!.send("start");
    await until(() => room.state.phase === "running");
    const runner = clients.find((c) => c.sessionId !== room.state.chaserId)!;
    await runner.leave();
    await sleep(150);
    expect(room.state.players.has(runner.sessionId)).toBe(false);
    expect(room.state.phase).toBe("running");
  });

  it("a touch catches the runner and catching everyone ends the round for the chaser", async () => {
    const { room, clients } = await roundRoom(2, 0.1);
    clients[0]!.send("start");
    await until(() => room.state.phase === "running");
    const chaser = room.state.players.get(room.state.chaserId)!;
    const [id, runner] = [...room.state.players.entries()].find(([i]) => i !== room.state.chaserId)!;
    // The round owns positions; put the runner next to the chaser as a stand-in for the chase.
    const round = (room as unknown as { round: { states: Map<string, { x: number; y: number; z: number }> } }).round;
    Object.assign(round.states.get(id)!, { x: chaser.x + 1, y: chaser.y, z: chaser.z });
    await until(() => room.state.phase === "ended");
    expect(room.state.winner).toBe("chaser");
    // The round is over: everyone is back in the lobby room, no longer knocked down.
    expect(runner.caught).toBe(false);
  });

  it("a mid-round joiner spectates, and the next round rotates the chaser", async () => {
    const { room, clients } = await roundRoom(2, 0.1);
    clients[0]!.send("start");
    await until(() => room.state.phase === "running");
    const first = room.state.chaserId;
    const late = await colyseus.connectTo(room, { nickname: "Late" });
    expect(room.state.players.get(late.sessionId)?.role).toBe("spectator");
    // End the round by running its timer out.
    const round = (room as unknown as { round: { timeLeft: number } }).round;
    round.timeLeft = 0.1;
    await until(() => room.state.phase === "ended");
    expect(room.state.winner).toBe("runners");
    clients[0]!.send("start");
    await until(() => room.state.phase === "headstart");
    expect(room.state.chaserId).not.toBe(first);
    expect(room.state.players.get(late.sessionId)?.role).not.toBe("spectator");
  });

  it("lets the host change the map on the end-of-round screen; everyone stays in the lobby room", async () => {
    const { room, clients } = await roundRoom(2, 0.1);
    clients[0]!.send("start");
    await until(() => room.state.phase === "running");
    (room as unknown as { round: { timeLeft: number } }).round.timeLeft = 0.1;
    await until(() => room.state.phase === "ended");
    clients[0]!.send("setMap", MAP_2.id);
    await until(() => room.state.mapId === MAP_2.id);
    expect(room.state.roundSeconds).toBe(MAP_2.defaultRoundSeconds);
    room.state.players.forEach((p) => {
      expect(Math.hypot(p.x, p.z)).toBeLessThanOrEqual(LOBBY_MAP.outerRadius);
      expect(p.y).toBe(0);
    });
  });
});

describe("text chat routing", () => {
  type Got = { nickname: string; text: string; color: string };
  const listen = (c: { onMessage: (t: string, f: (m: Got) => void) => void }) => {
    const got: Got[] = [];
    c.onMessage("chat", (m) => got.push(m));
    return got;
  };

  it("in the lobby everyone sees every message, with the sender's nickname and color", async () => {
    const { clients } = await roundRoom(3);
    const logs = clients.map(listen);
    clients[1]!.send("chat", { text: "  hello  " });
    await until(() => logs.every((l) => l.length === 1));
    for (const l of logs) expect(l[0]).toMatchObject({ nickname: "P1", text: "hello" });
    expect(logs[0]![0]!.color).toBe("#e6194b");
  });

  it("during a round spectator messages reach only spectators, while others reach everyone", async () => {
    const { room, clients } = await roundRoom(3, 0.1);
    clients[0]!.send("start");
    await until(() => room.state.phase === "running");
    const s1 = await colyseus.connectTo(room, { nickname: "S1" });
    const s2 = await colyseus.connectTo(room, { nickname: "S2" });
    const all = [...clients, s1, s2];
    const logs = all.map(listen);
    s1.send("chat", { text: "boo" });
    await until(() => logs[3]!.length === 1 && logs[4]!.length === 1);
    await sleep(100);
    expect(logs.map((l) => l.length)).toEqual([0, 0, 0, 1, 1]);
    clients[1]!.send("chat", { text: "to all" });
    await until(() => logs.every((l) => l.some((m) => m.text === "to all")));
  });

  it("a caught runner becomes a spectator for chat purposes", async () => {
    const { room, clients } = await roundRoom(3, 0.1);
    clients[0]!.send("start");
    await until(() => room.state.phase === "running");
    const chaser = room.state.players.get(room.state.chaserId)!;
    const [id] = [...room.state.players.entries()].find(([i]) => i !== room.state.chaserId)!;
    const round = (room as unknown as { round: { states: Map<string, { x: number; y: number; z: number }> } }).round;
    Object.assign(round.states.get(id)!, { x: chaser.x + 1, y: chaser.y, z: chaser.z });
    await until(() => room.state.players.get(id)!.caught);
    const logs = clients.map(listen);
    clients.find((c) => c.sessionId === id)!.send("chat", { text: "ouch" });
    await until(() => logs.some((l) => l.length > 0));
    await sleep(100);
    const got = clients.map((c, i) => [c.sessionId, logs[i]!.length] as const);
    expect(got.filter(([, n]) => n > 0).map(([s]) => s)).toEqual([id]);
  });

  it("quick-chat sends the preset text, junk and floods are dropped", async () => {
    const { clients } = await roundRoom(2);
    listen(clients[0]!);
    const log = listen(clients[1]!);
    clients[0]!.send("chat", { quick: 0 });
    clients[0]!.send("chat", { quick: 999 });
    clients[0]!.send("chat", { text: "   " });
    for (let i = 0; i < 10; i++) clients[0]!.send("chat", { text: `m${i}` });
    await sleep(300);
    expect(log[0]!.text).toBe("Nice one!");
    expect(log).toHaveLength(5);
  });
});

describe("scoreboard and rotation", () => {
  const timeOut = async (room: { state: GameState }) => {
    (room as unknown as { round: { timeLeft: number } }).round.timeLeft = 0.1;
    await until(() => room.state.phase === "ended");
  };

  it("scores a round when it ends and keeps totals across rounds", async () => {
    const { room, clients } = await roundRoom(3, 0.1);
    clients[0]!.send("start");
    await until(() => room.state.phase === "running");
    const chaserId = room.state.chaserId;
    await timeOut(room);
    // Runners lasted the whole (short) round: 3 bonus each; the chaser caught nobody.
    for (const [id, p] of room.state.players) {
      expect(p.lastRoundScore).toBe(id === chaserId ? 0 : 3);
      expect(p.score).toBe(p.lastRoundScore);
    }
    expect(room.state.roundsPlayed).toBe(1);
    clients[0]!.send("start");
    await until(() => room.state.phase === "running");
    const second = room.state.chaserId;
    await timeOut(room);
    expect(room.state.players.get(chaserId)!.score).toBe(3); // ran in round 2
    expect(room.state.players.get(second)!.score).toBe(3); // ran in round 1
    expect(room.state.roundsPlayed).toBe(2);
  });

  it("scores the chaser for catches and the catch-all bonus", async () => {
    const { room, clients } = await roundRoom(2, 0.1);
    clients[0]!.send("start");
    await until(() => room.state.phase === "running");
    const chaser = room.state.players.get(room.state.chaserId)!;
    const [id] = [...room.state.players.keys()].filter((k) => k !== room.state.chaserId);
    const round = (room as unknown as { round: { states: Map<string, { x: number; y: number; z: number }> } }).round;
    Object.assign(round.states.get(id!)!, { x: chaser.x + 1, y: chaser.y, z: chaser.z });
    await until(() => room.state.phase === "ended");
    expect(chaser.lastRoundScore).toBe(1 + 3);
    expect(room.state.players.get(id!)!.lastRoundScore).toBe(0);
  });

  it("rotates the chaser through every player before repeating", async () => {
    const { room, clients } = await roundRoom(3, 0.05);
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      clients[0]!.send("start");
      await until(() => room.state.phase === "running");
      seen.push(room.state.chaserId);
      await timeOut(room);
    }
    expect(new Set(seen).size).toBe(3);
  });
});

describe("power-ups and items switch", () => {
  it("defaults to on, and a round then has pads", async () => {
    const { room, clients } = await roundRoom(2, 5);
    expect(room.state.powerups).toBe(true);
    clients[0]!.send("start");
    await until(() => room.state.phase === "headstart");
    expect(room.state.pads.length).toBe(padSites(MAP_1).length);
    expect([...room.state.pads].every((p) => p.full && (PICKUP_TYPES as readonly string[]).includes(p.kind))).toBe(true);
  });

  it("only the host can switch it, and off means a round with no pads", async () => {
    const { room, clients } = await roundRoom(2, 5);
    clients[1]!.send("setPowerups", false);
    await room.waitForNextMessage();
    expect(room.state.powerups).toBe(true);
    clients[0]!.send("setPowerups", false);
    await until(() => !room.state.powerups);
    clients[0]!.send("start");
    await until(() => room.state.phase === "headstart");
    expect(room.state.pads.length).toBe(0);
  });

  it("can't be switched once a round has started", async () => {
    const { room, clients } = await roundRoom(2, 5);
    clients[0]!.send("start");
    await until(() => room.state.phase === "headstart");
    clients[0]!.send("setPowerups", false);
    await room.waitForNextMessage();
    expect(room.state.powerups).toBe(true);
  });

  it("gives a touched pad's power-up to the player in the synced state, and clears it when it lapses", async () => {
    const { room, clients } = await roundRoom(3, 0.1);
    clients[0]!.send("start");
    await until(() => room.state.phase === "headstart");
    const runnerId = [...room.state.players.keys()].find((id) => id !== room.state.chaserId)!;
    const round = (room as unknown as { round: { states: Map<string, { x: number; y: number; z: number }>; powerUps: Map<string, { left: number }>; pickups: { pads: Array<{ kind: string }> } } }).round;
    const pad = padSites(MAP_1)[0]!;
    round.pickups.pads[0]!.kind = "doubleJump";
    Object.assign(round.states.get(runnerId)!, { x: pad.x, y: pad.y, z: pad.z });
    await until(() => room.state.players.get(runnerId)!.powerUp !== "");
    const taken = room.state.players.get(runnerId)!;
    expect(taken[taken.powerUp as "doubleJump" | "glide" | "invulnerable"]).toBe(1);
    expect(room.state.players.get(runnerId)!.powerUpLeft).toBeGreaterThan(0);
    expect(room.state.pads[0]!.full).toBe(false);
    await until(() => room.state.phase === "running");
    // The roll is random; an invulnerable runner couldn't be caught, so let any power-up lapse first.
    round.powerUps.get(runnerId)!.left = 0;
    await until(() => room.state.players.get(runnerId)!.powerUp === "");
    const c = round.states.get(room.state.chaserId)!;
    Object.assign(round.states.get(runnerId)!, { x: c.x + 1, y: c.y, z: c.z });
    await until(() => room.state.players.get(runnerId)!.caught);
    expect(taken.doubleJump + taken.glide + taken.invulnerable).toBe(0);
  });

  it("puts a pistol in the player's synced item slot, and empties it when caught", async () => {
    const { room, clients } = await roundRoom(3, 0.1);
    clients[0]!.send("start");
    await until(() => room.state.phase === "headstart");
    const runnerId = [...room.state.players.keys()].find((id) => id !== room.state.chaserId)!;
    const round = (room as unknown as { round: { states: Map<string, { x: number; y: number; z: number }>; pickups: { pads: Array<{ kind: string }> } } }).round;
    const pad = padSites(MAP_1)[0]!;
    round.pickups.pads[0]!.kind = "pistol";
    Object.assign(round.states.get(runnerId)!, { x: pad.x, y: pad.y, z: pad.z });
    await until(() => room.state.players.get(runnerId)!.item === "pistol");
    expect(room.state.players.get(runnerId)!.powerUp).toBe("");
    await until(() => room.state.phase === "running");
    const c = round.states.get(room.state.chaserId)!;
    Object.assign(round.states.get(runnerId)!, { x: c.x + 1, y: c.y, z: c.z });
    await until(() => room.state.players.get(runnerId)!.caught);
    expect(room.state.players.get(runnerId)!.item).toBe("");
  });

  it("replicates smoke clouds to clients and clears them when the round ends", async () => {
    const { room, clients } = await roundRoom(3, 0.1);
    clients[0]!.send("start");
    await until(() => room.state.phase === "headstart");
    const round = (room as unknown as { round: { smokes: Array<{ x: number; y: number; z: number; left: number }>; removePlayer(id: string): unknown } }).round;
    round.smokes.push({ x: 3, y: 0, z: 4, left: 8 });
    await until(() => room.state.smokes.length === 1);
    expect(room.state.smokes[0]!.x).toBe(3);
    (room as unknown as { applyEvents(e: unknown): void }).applyEvents(round.removePlayer(room.state.chaserId));
    await until(() => room.state.smokes.length === 0);
  });

  it("puts a grapple in the item slot and syncs the pull when it fires", async () => {
    const { room, clients } = await roundRoom(3, 0.1);
    clients[0]!.send("start");
    await until(() => room.state.phase === "headstart");
    const runnerId = [...room.state.players.keys()].find((id) => id !== room.state.chaserId)!;
    const round = (room as unknown as { round: { states: Map<string, { x: number; y: number; z: number }>; pickups: { pads: Array<{ kind: string }> } } }).round;
    const pad = padSites(MAP_1)[0]!;
    round.pickups.pads[0]!.kind = "grapple";
    Object.assign(round.states.get(runnerId)!, { x: pad.x, y: pad.y, z: pad.z });
    await until(() => room.state.players.get(runnerId)!.item === "grapple");
    const st = round.states.get(runnerId)!;
    const targetX = st.x + 5;
    Object.assign(st, { grapple: 0.5, grappleX: targetX, grappleY: st.y, grappleZ: st.z });
    await until(() => room.state.players.get(runnerId)!.grappleX === targetX);
    expect(room.state.players.get(runnerId)!.grappleX).not.toBe(0);
    expect(room.state.players.get(runnerId)!.item).toBe("grapple");
  });
});

describe("lobby room", () => {
  it("puts joiners in the lobby room, puts everyone back after a round, and never catches there", async () => {
    const { room, clients } = await roundRoom(2, 0.1);
    room.state.players.forEach((p) => expect(Math.hypot(p.x, p.z)).toBeLessThan(LOBBY_MAP.outerRadius));
    clients[0]!.send("start");
    await until(() => room.state.phase === "running");
    // The round map is far bigger than the lobby room, so runners spawn outside it.
    expect([...room.state.players.values()].some((p) => Math.hypot(p.x, p.z) > LOBBY_MAP.outerRadius || p.role === "chaser")).toBe(true);
    (room as unknown as { round: { timeLeft: number } }).round.timeLeft = 0.1;
    await until(() => room.state.phase === "ended");
    room.state.players.forEach((p) => {
      expect(Math.hypot(p.x, p.z)).toBeLessThan(LOBBY_MAP.outerRadius);
      expect(p.caught).toBe(false);
    });
    // Two players side by side in the lobby are never caught.
    await sleep(200);
    expect(room.state.players.size).toBe(2);
    room.state.players.forEach((p) => expect(p.caught).toBe(false));
  });
});

describe("lobby dashboard odds", () => {
  const total = (room: { state: GameState }) => [...room.state.odds].reduce((a, b) => a + b, 0);

  it("starts with equal odds totalling 100", async () => {
    const { room } = await roundRoom(2, 5);
    expect(room.state.odds.length).toBe(PICKUP_TYPES.length);
    expect(total(room)).toBe(100);
    expect(Math.max(...room.state.odds) - Math.min(...room.state.odds)).toBeLessThanOrEqual(1);
  });

  it("host sets one odd, the rest rescale, and everyone sees a chat line", async () => {
    const { room, clients } = await roundRoom(2, 5);
    const lines: Array<{ text: string; system?: boolean }> = [];
    clients[1]!.onMessage("chat", (m: { text: string; system?: boolean }) => lines.push(m));
    const i = PICKUP_TYPES.indexOf("pistol");
    clients[0]!.send("setOdds", { type: "pistol", percent: 40 });
    await until(() => room.state.odds[i] === 40);
    expect(total(room)).toBe(100);
    await until(() => lines.length > 0);
    expect(lines[0]).toMatchObject({ text: "P0 set pistol to 40%", system: true });
  });

  it("ignores non-hosts, bad messages and changes during a round", async () => {
    const { room, clients } = await roundRoom(2, 5);
    const before = [...room.state.odds];
    clients[1]!.send("setOdds", { type: "pistol", percent: 40 });
    clients[0]!.send("setOdds", { type: "bogus", percent: 40 });
    clients[0]!.send("setOdds", { type: "pistol", percent: "x" });
    await room.waitForNextMessage();
    await room.waitForNextMessage();
    await room.waitForNextMessage();
    expect([...room.state.odds]).toEqual(before);
    clients[0]!.send("start");
    await until(() => room.state.phase === "headstart");
    clients[0]!.send("setOdds", { type: "pistol", percent: 40 });
    await room.waitForNextMessage();
    expect([...room.state.odds]).toEqual(before);
  });

  it("names every pickup type in its announcement, items included", async () => {
    const { room, clients } = await roundRoom(2, 5);
    const lines: string[] = [];
    clients[1]!.onMessage("chat", (m: { text: string }) => lines.push(m.text));
    clients[0]!.send("setOdds", { type: "grapple", percent: 30 });
    clients[0]!.send("setOdds", { type: "smoke", percent: 30 });
    await until(() => lines.length >= 2);
    expect(lines).toEqual(["P0 set grapple to 30%", "P0 set smoke bomb to 30%"]);
    expect(room.state.odds[PICKUP_TYPES.indexOf("smoke")]).toBe(30);
  });

  it("keeps the round length during a round", async () => {
    const { room, clients } = await roundRoom(2, 5);
    const before = room.state.roundSeconds;
    clients[0]!.send("start");
    await until(() => room.state.phase === "headstart");
    clients[0]!.send("setRoundLength", before === 90 ? 120 : 90);
    await room.waitForNextMessage();
    expect(room.state.roundSeconds).toBe(before);
  });

  it("pads roll with the room's odds, and 0% removes a type", async () => {
    const { room, clients } = await roundRoom(2, 5);
    clients[0]!.send("setOdds", { type: "pistol", percent: 100 });
    await until(() => room.state.odds[PICKUP_TYPES.indexOf("pistol")] === 100);
    clients[0]!.send("start");
    await until(() => room.state.phase === "headstart");
    expect(room.state.pads.length).toBeGreaterThan(0);
    expect([...room.state.pads].every((p) => p.kind === "pistol")).toBe(true);
  });

  it("round length, map and the switch changes are announced; non-hosts' are not", async () => {
    const { room, clients } = await roundRoom(2, 5);
    const lines: string[] = [];
    clients[1]!.onMessage("chat", (m: { text: string }) => lines.push(m.text));
    clients[1]!.send("setRoundLength", 90);
    clients[0]!.send("setRoundLength", 90);
    clients[0]!.send("setPowerups", false);
    await until(() => lines.length >= 2);
    expect(lines).toEqual(["P0 set the round length to 90s", "P0 turned power-ups and items off"]);
  });
});

describe("lobby practice props", () => {
  it("shows the cycling pad and the three course pads in the lobby; touching it gives its pickup, and starting a round clears it", async () => {
    const { room, clients } = await roundRoom(2, 5);
    expect(room.state.pads.length).toBe(4);
    expect(room.state.pads[0]!.kind).toBe(PICKUP_TYPES[0]);
    const id = clients[0]!.sessionId;
    const pad = padSites(LOBBY_MAP)[0]!;
    Object.assign(room.state.players.get(id)!, { x: pad.x, y: pad.y, z: pad.z });
    await until(() => room.state.players.get(id)!.powerUp !== "");
    const me = room.state.players.get(id)!;
    expect(me.powerUp).toBe(PICKUP_TYPES[0]);
    expect(me[me.powerUp as "doubleJump"]).toBe(1);
    expect(room.state.pads[0]!.full).toBe(false);
    clients[0]!.send("start");
    await until(() => room.state.phase === "headstart");
    expect(room.state.pads.length).toBe(padSites(MAP_1).length);
    expect([...room.state.players.values()].every((p) => p.powerUp === "" && p.item === "")).toBe(true);
  });

  it("lets a lobby player throw a smoke bomb and everyone sees the cloud", async () => {
    const { room, clients } = await roundRoom(2, 5);
    const heard: unknown[] = [];
    clients[1]!.onMessage("smoke", (m) => heard.push(m));
    const id = clients[0]!.sessionId;
    (room as unknown as { practice: { items: Map<string, string> } }).practice.items.set(id, "smoke");
    clients[0]!.send("input", { seq: 1, use: true });
    clients[0]!.send("input", { seq: 2, use: false });
    await until(() => room.state.smokes.length === 1);
    expect(room.state.players.get(id)!.item).toBe("");
    await until(() => heard.length === 1);
  });
});
