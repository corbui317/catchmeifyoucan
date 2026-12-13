import { describe, expect, it } from "vitest";
import { BOUNCE_SECONDS, bounceOutOffset, consumeSkipWelcome, letterIdle, skipWelcomeNextLoad } from "./welcome-rules";

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

describe("welcome skip flag", () => {
  it("is off by default, on after Leave room, and used up by one load", () => {
    const s = memory();
    expect(consumeSkipWelcome(s)).toBe(false);
    skipWelcomeNextLoad(s);
    expect(consumeSkipWelcome(s)).toBe(true);
    expect(consumeSkipWelcome(s)).toBe(false);
  });
  it("shows the welcome screen when storage throws", () => {
    const broken = { getItem: () => { throw new Error("no"); }, removeItem: () => {} };
    expect(consumeSkipWelcome(broken)).toBe(false);
  });
});

describe("letter motion", () => {
  it("bobs within a small range", () => {
    for (let t = 0; t < 10; t += 0.3) expect(Math.abs(letterIdle(2, t).y)).toBeLessThanOrEqual(0.3);
  });
  it("squats first, then rises out of view", () => {
    expect(bounceOutOffset(0)).toBe(0);
    expect(bounceOutOffset(0.1)).toBeLessThan(0);
    expect(bounceOutOffset(BOUNCE_SECONDS)).toBeGreaterThan(30);
    expect(bounceOutOffset(0.6)).toBeGreaterThan(bounceOutOffset(0.4));
  });
});
