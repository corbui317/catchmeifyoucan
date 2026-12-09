import { describe, expect, it } from "vitest";
import { DUST_CAPACITY, DUST_LIFE, DustField, SPRINT_SPEED, shouldEmitDust } from "./dust";

const sprint = { speed: 9.6, airborne: false, dive: 0, caught: false };

describe("sprint dust emit rule", () => {
  it("emits while sprinting on the ground", () => {
    expect(shouldEmitDust(sprint)).toBe(true);
    expect(shouldEmitDust({ ...sprint, speed: 10.56 })).toBe(true);
  });
  it("does not emit while walking, even as a faster chaser", () => {
    expect(shouldEmitDust({ ...sprint, speed: 6 })).toBe(false);
    expect(shouldEmitDust({ ...sprint, speed: 6.6 })).toBe(false);
    expect(6.6).toBeLessThan(SPRINT_SPEED);
  });
  it("does not emit when airborne, diving or caught", () => {
    expect(shouldEmitDust({ ...sprint, airborne: true })).toBe(false);
    expect(shouldEmitDust({ ...sprint, dive: 1 })).toBe(false);
    expect(shouldEmitDust({ ...sprint, dive: 2 })).toBe(false);
    expect(shouldEmitDust({ ...sprint, caught: true })).toBe(false);
  });
});

describe("dust pool", () => {
  it("never grows past its fixed capacity and recycles the oldest", () => {
    const f = new DustField();
    const ref = f.puffs;
    for (let i = 0; i < DUST_CAPACITY * 3; i++) f.spawn(i, 0, 0, 0, 0, 0);
    expect(f.puffs).toBe(ref);
    expect(f.puffs.length).toBe(DUST_CAPACITY);
    expect(f.activeCount).toBe(DUST_CAPACITY);
  });
  it("retires puffs after their life and moves them meanwhile", () => {
    const f = new DustField();
    f.spawn(0, 0, 0, 1, 0, 0);
    f.update(0.1);
    expect(f.puffs[0]!.x).toBeCloseTo(0.1);
    f.update(DUST_LIFE);
    expect(f.activeCount).toBe(0);
  });
});
