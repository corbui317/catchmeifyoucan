import { describe, expect, it } from "vitest";
import { fadeToward, glowAnchor, glowOpacity, GLOW_RANGE, showThreatGlow, threatGlow } from "./threat-glow";

const origin = { x: 0, z: 0 };

describe("threat glow rule", () => {
  it("is off at the range and beyond, rising as the chaser closes in", () => {
    expect(threatGlow(0, origin, { x: 0, z: -GLOW_RANGE }).intensity).toBe(0);
    expect(threatGlow(0, origin, { x: 0, z: -40 }).intensity).toBe(0);
    const far = threatGlow(0, origin, { x: 0, z: -20 }).intensity;
    const mid = threatGlow(0, origin, { x: 0, z: -10 }).intensity;
    const near = threatGlow(0, origin, { x: 0, z: -2 }).intensity;
    expect(far).toBeGreaterThan(0);
    expect(mid).toBeGreaterThan(far);
    expect(near).toBeGreaterThan(mid);
    expect(near).toBeLessThanOrEqual(1);
  });
  it("points at the chaser relative to the camera (yaw 0 looks toward -z)", () => {
    expect(threatGlow(0, origin, { x: 0, z: -10 }).angle).toBeCloseTo(0);
    expect(threatGlow(0, origin, { x: 10, z: 0 }).angle).toBeCloseTo(Math.PI / 2);
    expect(threatGlow(0, origin, { x: -10, z: 0 }).angle).toBeCloseTo(-Math.PI / 2);
    expect(Math.abs(threatGlow(0, origin, { x: 0, z: 10 }).angle)).toBeCloseTo(Math.PI);
  });
  it("turns with the camera yaw", () => {
    // yaw PI/2: camera looks along -x, so a chaser at -x is straight ahead.
    expect(threatGlow(Math.PI / 2, origin, { x: -10, z: 0 }).angle).toBeCloseTo(0);
    expect(threatGlow(Math.PI / 2, origin, { x: 0, z: -10 }).angle).toBeCloseTo(Math.PI / 2);
  });
  it("gives the same glow at the same distance and bearing wherever the runner stands", () => {
    const a = threatGlow(0.3, { x: 50, z: 7 }, { x: 56, z: 1 });
    const b = threatGlow(0.3, origin, { x: 6, z: -6 });
    expect(a.angle).toBeCloseTo(b.angle);
    expect(a.intensity).toBeCloseTo(b.intensity);
  });
  it("anchors on the matching screen edge", () => {
    expect(glowAnchor(0)).toEqual({ x: 0.5, y: 0 });
    expect(glowAnchor(Math.PI / 2).x).toBeCloseTo(1);
    expect(glowAnchor(-Math.PI / 2).x).toBeCloseTo(0);
    expect(glowAnchor(Math.PI).y).toBeCloseTo(1);
  });
});

describe("threat glow visibility", () => {
  it("shows to free runners during a round only", () => {
    expect(showThreatGlow("runner", false, "running")).toBe(true);
    expect(showThreatGlow("runner", false, "headstart")).toBe(true);
    expect(showThreatGlow("runner", true, "running")).toBe(false);
    expect(showThreatGlow("chaser", false, "running")).toBe(false);
    expect(showThreatGlow("spectator", false, "running")).toBe(false);
    expect(showThreatGlow("runner", false, "lobby")).toBe(false);
    expect(showThreatGlow("runner", false, "ended")).toBe(false);
  });
});

describe("fade", () => {
  it("moves smoothly toward the target without overshooting", () => {
    const a = fadeToward(0, 1, 0.016);
    expect(a).toBeGreaterThan(0);
    expect(a).toBeLessThan(1);
    expect(fadeToward(a, 1, 0.016)).toBeGreaterThan(a);
  });
});

describe("glowOpacity", () => {
  it("scales with strength, clamps to 0..1 and goes fully off at zero strength", () => {
    expect(glowOpacity(0.5, 1)).toBe(0.5);
    expect(glowOpacity(0.5, 0.5)).toBe(0.25);
    expect(glowOpacity(0.8, 2)).toBe(1);
    expect(glowOpacity(0.9, 0)).toBe(0);
    expect(glowOpacity(0.005, 1)).toBe(0);
  });
});
