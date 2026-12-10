import { describe, expect, it } from "vitest";
import { MAP_1, NO_INPUT, TICK_DT, TUNING, createPlayerState, spawnState, stepPlayer, type PlayerInput, type PlayerState } from "@catchme/shared";
import { OwnPlayer, movementFrozen } from "./own-player";
import { SPRINT_SPEED } from "./dust";

const TICK_MS = TICK_DT * 1000;
const start = () => spawnState({ x: 0, z: 18 }, MAP_1);

/** Client predicts each input at once; the server applies it `lagTicks` later and sends its state back. */
function play(inputs: PlayerInput[], lagTicks: number, onFrame?: (own: OwnPlayer, now: number) => void) {
  const own = new OwnPlayer(start(), MAP_1);
  let server: PlayerState = start();
  const corrections: number[] = [];
  inputs.forEach((input, n) => {
    const now = n * TICK_MS;
    own.tick(input, now);
    const ack = n - lagTicks;
    if (ack >= 0) {
      server = stepPlayer(server, inputs[ack]!);
      own.onServerState({ ...server }, inputs[ack]!.seq);
      corrections.push(Math.hypot(own.offset.x, own.offset.y, own.offset.z));
    }
    onFrame?.(own, now);
  });
  return { own, corrections };
}

const run = (n: number, o: Partial<PlayerInput> = {}, from = 1): PlayerInput[] =>
  Array.from({ length: n }, (_, i) => ({ ...NO_INPUT, seq: from + i, moveX: 1, ...o }));

describe("own player prediction", () => {
  it("needs no correction through a whole dive when the server agrees", () => {
    const inputs = [...run(10), ...run(1, { dive: true }, 11), ...run(40, {}, 12)];
    const { corrections } = play(inputs, 4);
    expect(Math.max(...corrections)).toBe(0);
  });

  it("does not jump when a matching server state arrives between ticks", () => {
    const inputs = run(20);
    const own = new OwnPlayer(start(), MAP_1);
    let server = start();
    for (let n = 0; n < inputs.length; n++) {
      own.tick(inputs[n]!, n * TICK_MS);
      const mid = n * TICK_MS + TICK_MS / 2;
      const before = own.renderPosition(mid);
      if (n >= 3) {
        server = stepPlayer(server, inputs[n - 3]!);
        own.onServerState({ ...server }, inputs[n - 3]!.seq);
      }
      const after = own.renderPosition(mid);
      expect(after.x).toBeCloseTo(before.x, 9);
      expect(after.z).toBeCloseTo(before.z, 9);
    }
  });

  it("smooths a small correction instead of snapping, without moving the drawn position at that instant", () => {
    const own = new OwnPlayer(start(), MAP_1);
    const inputs = run(5);
    inputs.forEach((i, n) => own.tick(i, n * TICK_MS));
    const t = 4 * TICK_MS + 10;
    const before = own.renderPosition(t);
    // The server says we are 0.5 units behind where we predicted.
    const server = { ...stepPlayer(start(), inputs[0]!), x: stepPlayer(start(), inputs[0]!).x - 0.5 };
    own.onServerState(server, 1);
    const after = own.renderPosition(t);
    expect(after.x).toBeCloseTo(before.x, 9);
    expect(own.offset.x).toBeCloseTo(0.5, 9);
    own.decay(1);
    expect(Math.abs(own.offset.x)).toBeLessThan(0.001);
  });

  it("reports walking speed, not a burst, when a correction arrives mid-walk", () => {
    const own = new OwnPlayer(start(), MAP_1);
    const inputs = run(6);
    inputs.forEach((i, n) => own.tick(i, n * TICK_MS));
    expect(own.horizontalSpeed()).toBeCloseTo(TUNING.moveSpeed, 6);
    const first = stepPlayer(start(), inputs[0]!);
    own.onServerState({ ...first, x: first.x - 0.5 }, 1);
    expect(own.horizontalSpeed()).toBeCloseTo(TUNING.moveSpeed, 6);
    expect(own.horizontalSpeed()).toBeLessThan(SPRINT_SPEED);
  });

  it("snaps on a large correction (teleport to a spawn)", () => {
    const own = new OwnPlayer(start(), MAP_1);
    own.tick(run(1)[0]!, 0);
    own.onServerState(createPlayerState({ x: 0, z: 0 }), 1);
    expect(own.offset).toEqual({ x: 0, y: 0, z: 0 });
    expect(own.renderPosition(TICK_MS).x).toBeCloseTo(0, 9);
  });
});

describe("movementFrozen", () => {
  it("freezes caught players, spectators, and the chaser during the head start only", () => {
    expect(movementFrozen("running", { role: "runner", caught: true })).toBe(true);
    expect(movementFrozen("running", { role: "spectator", caught: false })).toBe(true);
    expect(movementFrozen("headstart", { role: "chaser", caught: false })).toBe(true);
    expect(movementFrozen("running", { role: "chaser", caught: false })).toBe(false);
    expect(movementFrozen("headstart", { role: "runner", caught: false })).toBe(false);
    expect(movementFrozen("lobby", undefined)).toBe(false);
  });
});
