import { describe, expect, it } from "vitest";
import { MAP_1, TUNING, hiddenBySmoke, inSmoke, smokeLanding } from "./index";

const cloud = { x: 0, y: 0, z: 0, left: 8 };

describe("smoke geometry", () => {
  it("hides someone inside from a viewer outside, but not from someone in the same cloud", () => {
    const inside = { x: 1, y: 0, z: 0 };
    const outside = { x: 10, y: 0, z: 0 };
    expect(hiddenBySmoke([cloud], outside, inside)).toBe(true);
    expect(hiddenBySmoke([cloud], { x: -1, y: 0, z: 0 }, inside)).toBe(false);
  });
  it("does not hide anyone outside a cloud, and a viewer inside sees outsiders", () => {
    expect(hiddenBySmoke([cloud], { x: 1, y: 0, z: 0 }, { x: 10, y: 0, z: 0 })).toBe(false);
    expect(hiddenBySmoke([], { x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: 0 })).toBe(false);
  });
  it("is about 5 wide and ends at its edge", () => {
    expect(inSmoke([cloud], { x: TUNING.smokeRadius - 0.1, y: 0, z: 0 })).toBe(true);
    expect(inSmoke([cloud], { x: TUNING.smokeRadius + 0.1, y: 0, z: 0 })).toBe(false);
  });
  it("lands at the throw range when aimed level, and at the feet when aimed straight down", () => {
    const feet = { x: 0, y: 0, z: 0 };
    const far = smokeLanding(MAP_1, feet, { faceX: 0, faceZ: -1 }, { aimX: 0, aimY: 0, aimZ: -1 });
    expect(Math.hypot(far.x - feet.x, far.z - feet.z)).toBeCloseTo(TUNING.smokeThrowRange);
    const down = smokeLanding(MAP_1, feet, { faceX: 0, faceZ: -1 }, { aimX: 0, aimY: -1, aimZ: 0 });
    expect(Math.hypot(down.x, down.z)).toBeCloseTo(0);
  });
  it("lands short when the aim hits the ground inside the range", () => {
    const feet = { x: 0, y: 0, z: 0 };
    const k = smokeLanding(MAP_1, feet, { faceX: 0, faceZ: -1 }, { aimX: 0, aimY: -0.9, aimZ: -0.436 });
    expect(Math.hypot(k.x, k.z)).toBeLessThan(TUNING.smokeThrowRange);
  });
});
