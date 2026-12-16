import { describe, expect, it } from "vitest";
import { CONFETTI_CAPACITY, CONFETTI_LIFE, ConfettiField, buttonPress, confettiCount } from "./confetti";

describe("confettiCount", () => {
  it("is toned down with reduced motion and at Low quality", () => {
    const full = confettiCount(false, "high");
    expect(confettiCount(false, "medium")).toBe(full);
    expect(confettiCount(true, "high")).toBeLessThan(full);
    expect(confettiCount(false, "low")).toBeLessThan(full);
    expect(confettiCount(true, "low")).toBeLessThan(confettiCount(true, "high"));
    expect(confettiCount(true, "low")).toBeGreaterThan(0);
    expect(full).toBeLessThanOrEqual(CONFETTI_CAPACITY);
  });
});

describe("ConfettiField", () => {
  it("throws pieces up, they fall, and they disappear after their life", () => {
    const f = new ConfettiField();
    f.burst(0, 8, 0, 40, 1, () => 0.5);
    expect(f.activeCount).toBe(40);
    f.update(0.2);
    expect(f.pieces[0]!.y).toBeGreaterThan(8);
    for (let t = 0; t < 40; t++) f.update(0.1);
    expect(f.pieces[0]!.vy).toBeLessThan(0);
    for (let t = 0; t < CONFETTI_LIFE * 10; t++) f.update(0.1);
    expect(f.activeCount).toBe(0);
  });

  it("recycles the oldest pieces instead of growing", () => {
    const f = new ConfettiField();
    f.burst(0, 0, 0, CONFETTI_CAPACITY + 20);
    expect(f.activeCount).toBe(CONFETTI_CAPACITY);
  });
});

describe("buttonPress", () => {
  it("is down while cooling, then rises back up", () => {
    expect(buttonPress(3)).toBe(1);
    expect(buttonPress(0.25)).toBeCloseTo(0.5);
    expect(buttonPress(0)).toBe(0);
  });
});

describe("ConfettiField.clear", () => {
  it("drops every piece at once", () => {
    const f = new ConfettiField();
    f.burst(0, 0, 0, 20);
    f.clear();
    expect(f.activeCount).toBe(0);
  });
});
