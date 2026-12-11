import { describe, expect, it } from "vitest";
import { advancePhase, computePose } from "./pose";

const base = { speed: 0, airborne: false, dive: 0, slide: 0, caught: false, phase: 1 };

describe("computePose", () => {
  it("stands still without swinging", () => {
    const p = computePose(base);
    expect(Math.abs(p.legL) + Math.abs(p.legR) + p.pitch + p.lie).toBe(0);
  });
  it("swings limbs in opposition when running", () => {
    const p = computePose({ ...base, speed: 8 });
    expect(p.legL).toBeCloseTo(-p.legR);
    expect(p.armL).toBeCloseTo(-p.legL);
    expect(p.pitch).toBeGreaterThan(0);
  });
  it("knocks a pistol-stunned player down, and stands them up when it ends", () => {
    expect(computePose({ ...base, stun: 1.5, speed: 8 }).lie).toBe(1);
    expect(computePose({ ...base, stun: 0 }).lie).toBe(0);
  });
  it("knocks caught players down regardless of other state", () => {
    expect(computePose({ ...base, caught: true, speed: 8, dive: 1 }).lie).toBe(1);
  });
  it("leans back low with legs forward for a slide", () => {
    const p = computePose({ ...base, slide: 1, speed: 9 });
    expect(p.pitch).toBeLessThan(0);
    expect(p.bob).toBeLessThan(0);
    expect(p.legL).toBeGreaterThan(1);
  });
  it("pitches the body flat for a dive", () => {
    expect(computePose({ ...base, dive: 1 }).pitch).toBeGreaterThan(1.2);
    expect(computePose({ ...base, dive: 2 }).pitch).toBeCloseTo(Math.PI / 2);
  });
  it("uses a jump pose in the air", () => {
    expect(computePose({ ...base, airborne: true, speed: 8 }).armL).toBeLessThan(-2);
  });
  it("advances the phase faster at speed", () => {
    expect(advancePhase(0, 10, 0.1)).toBeGreaterThan(advancePhase(0, 0, 0.1));
  });
  it("climbs with arms reaching up, swinging in opposition, and hangs still when not moving", () => {
    const moving = computePose({ ...base, climb: 1, speed: 3 });
    expect(moving.armL).toBeLessThan(-1.5);
    expect(moving.legL).toBeCloseTo(1 - moving.legR);
    expect(moving.pitch).toBeLessThan(0.3);
    const hang = computePose({ ...base, climb: 1, speed: 0 });
    expect(hang.legL).toBeCloseTo(hang.legR);
    expect(hang.armL).toBeCloseTo(hang.armR);
  });
});
