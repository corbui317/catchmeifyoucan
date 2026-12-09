import { describe, expect, it } from "vitest";
import { ARENA_HALF_SIZE, MOVE_SPEED, NO_INPUT, TICK_DT, TICK_RATE, sanitizeInput, stepPlayer } from "./sim";

function run(ticks: number, input: { moveX: number; moveZ: number }) {
  let s = { x: 0, z: 0 };
  for (let n = 0; n < ticks; n++) s = stepPlayer(s, input);
  return s;
}

describe("stepPlayer", () => {
  it("moves at MOVE_SPEED: one second of forward input travels MOVE_SPEED units", () => {
    const s = run(TICK_RATE, { moveX: 1, moveZ: 0 });
    expect(s.x).toBeCloseTo(MOVE_SPEED, 5);
    expect(s.z).toBeCloseTo(0, 5);
  });

  it("stands still with no input", () => {
    expect(run(100, NO_INPUT)).toEqual({ x: 0, z: 0 });
  });

  it("does not move faster diagonally", () => {
    const s = run(TICK_RATE, { moveX: 1, moveZ: -1 });
    expect(Math.hypot(s.x, s.z)).toBeCloseTo(MOVE_SPEED, 5);
  });

  it("stays inside the arena", () => {
    const s = run(TICK_RATE * 60, { moveX: 1, moveZ: 1 });
    expect(s.x).toBe(ARENA_HALF_SIZE);
    expect(s.z).toBe(ARENA_HALF_SIZE);
  });

  it("uses a fixed timestep by default", () => {
    expect(stepPlayer({ x: 0, z: 0 }, { moveX: 1, moveZ: 0 }).x).toBeCloseTo(MOVE_SPEED * TICK_DT, 10);
  });
});

describe("sanitizeInput", () => {
  it("replaces junk with zero and clamps length", () => {
    expect(sanitizeInput({ moveX: NaN, moveZ: Infinity })).toEqual({ moveX: 0, moveZ: 0 });
    expect(sanitizeInput(undefined)).toEqual({ moveX: 0, moveZ: 0 });
    const s = sanitizeInput({ moveX: 100, moveZ: 0 });
    expect(s.moveX).toBe(1);
  });
});
