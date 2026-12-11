import { describe, expect, it } from "vitest";
import { PICKUP_TYPES } from "./pickups";
import { equalOdds, oddsToWeights, parseOddsMessage, setOdd } from "./odds";

const total = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);

describe("pickup odds percentages", () => {
  it("default is equal and totals 100", () => {
    const o = equalOdds();
    expect(Object.keys(o).sort()).toEqual([...PICKUP_TYPES].sort());
    expect(total(o)).toBe(100);
    const vals = Object.values(o);
    expect(Math.max(...vals) - Math.min(...vals)).toBeLessThanOrEqual(1);
  });

  it("raising one lowers the others in proportion, keeping a whole-number total of 100", () => {
    const start = { ...equalOdds(), doubleJump: 40, glide: 20, invulnerable: 20, pistol: 20 };
    const o = setOdd(start, "pistol", 40);
    expect(o.pistol).toBe(40);
    expect(total(o)).toBe(100);
    // doubleJump started at twice the others, so it stays about twice them.
    expect(o.doubleJump).toBeGreaterThan(o.glide);
    expect(Math.abs(o.doubleJump - 2 * o.glide)).toBeLessThanOrEqual(1);
    for (const v of Object.values(o)) expect(Number.isInteger(v)).toBe(true);
  });

  it("0% removes a type and the rest rescale to 100", () => {
    const o = setOdd(equalOdds(), "glide", 0);
    expect(o.glide).toBe(0);
    expect(total(o)).toBe(100);
    expect(oddsToWeights(o).glide).toBeUndefined();
    expect(Object.keys(oddsToWeights(o))).not.toContain("glide");
  });

  it("100% leaves the rest at 0", () => {
    const o = setOdd(equalOdds(), "pistol", 100);
    expect(o.pistol).toBe(100);
    expect(total(o)).toBe(100);
  });

  it("splits the remainder evenly when the others were all at 0", () => {
    let o = equalOdds();
    o = setOdd(o, "pistol", 100);
    o = setOdd(o, "pistol", 40);
    expect(o.pistol).toBe(40);
    expect(total(o)).toBe(100);
    expect(o.glide).toBeGreaterThan(0);
  });

  it("clamps and rounds untrusted values", () => {
    expect(setOdd(equalOdds(), "pistol", 250).pistol).toBe(100);
    expect(setOdd(equalOdds(), "pistol", -5).pistol).toBe(0);
    expect(setOdd(equalOdds(), "pistol", 33.6).pistol).toBe(34);
    expect(total(setOdd(equalOdds(), "pistol", Number.NaN))).toBe(100);
  });

  it("parses messages, rejecting unknown types and non-numbers", () => {
    expect(parseOddsMessage({ type: "pistol", percent: 30 })).toEqual({ type: "pistol", percent: 30 });
    expect(parseOddsMessage({ type: "bogus", percent: 30 })).toBeUndefined();
    expect(parseOddsMessage({ type: "pistol", percent: "x" })).toBeUndefined();
    expect(parseOddsMessage(null)).toBeUndefined();
  });
});
