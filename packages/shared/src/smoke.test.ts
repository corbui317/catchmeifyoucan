import { describe, expect, it } from "vitest";
import { MAP_1, TUNING, groundHeight, hiddenBySmoke, inSmoke, smokeLanding, type MapDef } from "./index";

const cloud = { x: 0, y: 0, z: 0, left: 8 };
const C = MAP_1.chaserSpawn;
const gy = groundHeight(MAP_1, C.x, C.z);
/** A wall across x at the chaser spawn: thin (x from -0.5 to 0.5) or a wide walkable block (-3 to 3), 4 tall. */
const wallMap = (halfThickness: number): MapDef => ({ ...MAP_1, walls: [{ x: C.x, z: C.z, angle: Math.PI / 2, halfLength: 8, halfThickness, height: 4, walkableTop: true }] });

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
  it("stops short of a wall instead of landing on its far side", () => {
    const feet = { x: C.x + 3, y: gy, z: C.z };
    const at = smokeLanding(wallMap(0.5), feet, { faceX: -1, faceZ: 0 }, { aimX: -1, aimY: 0, aimZ: 0 });
    expect(at.x).toBeGreaterThan(C.x + 0.5);
    expect(at.x).toBeLessThan(C.x + 1);
  });
  it("lands on the roof the thrower stands on", () => {
    const feet = { x: C.x + 2, y: gy + 4, z: C.z };
    const at = smokeLanding(wallMap(3), feet, { faceX: -1, faceZ: 0 }, { aimX: 0, aimY: -1, aimZ: 0 });
    expect(at.y).toBeCloseTo(gy + 4);
  });
});
