import { describe, expect, it } from "vitest";
import { MAP_1, type MapDef } from "@catchme/shared";
import { mapBlockers, wallBlocker, borderBlocker, groundBlocker } from "./blockers";
import { clampCameraDistance, type Vec3 } from "./collision";

const R = 0.4;
const unit = (x: number, y: number, z: number): Vec3 => {
  const l = Math.hypot(x, y, z);
  return { x: x / l, y: y / l, z: z / l };
};

describe("rotated wall", () => {
  // Diagonal wall through (10, 0), long axis 45 degrees. An axis-aligned box would reach (10, 3) but the true wall does not.
  const wall = { x: 10, z: 0, angle: Math.PI / 4, halfLength: 3, halfThickness: 0.5, height: 3 };
  const b = wallBlocker(wall, 0);
  const o = { x: 0, y: 1.5, z: 0 };
  it("blocks through its true face", () => {
    const d = clampCameraDistance(o, unit(1, 0, 0), 20, [b], R);
    expect(d).toBeGreaterThan(8);
    expect(d).toBeLessThan(10);
  });
  it("lets the ray pass where only its axis-aligned bounds would be", () => {
    // (8.2, 2) lies inside the wall's axis-aligned bounds but well clear of the wall itself.
    expect(b.hit({ x: 8.2, y: 1.5, z: 2 }, unit(0, 0, 1), 1, R)).toBeNull();
  });
});

describe("border wall", () => {
  const b = borderBlocker(28);
  it("stops the camera inside the border, even when high above it", () => {
    expect(b.hit({ x: 20, y: 50, z: 0 }, unit(1, 0, 0), 20, R)).toBeCloseTo(28 - R - 20);
  });
  it("ignores rays that stay inside", () => {
    expect(b.hit({ x: 0, y: 2, z: 0 }, unit(1, 0, 0), 20, R)).toBeNull();
  });
});

describe("ground, ring cliffs and ramp sides", () => {
  const g = groundBlocker(MAP_1);
  it("stops a camera going down into flat ground", () => {
    const d = g.hit({ x: 0, y: 3, z: 0 }, unit(0, -1, 0), 10, R)!;
    expect(d).toBeCloseTo(3 - R, 1);
  });
  it("stops a camera behind the player at a ring cliff", () => {
    // Pivot on the low center ring, camera swinging out sideways and low into the 2.5-high cliff at r=12.
    const d = g.hit({ x: 11, y: 1.5, z: 0 }, unit(1, 0, 0), 7, R)!;
    expect(d).toBeLessThan(1);
    expect(d).toBeGreaterThanOrEqual(0);
  });
  it("stops at a ramp side", () => {
    const r = MAP_1.ramps[0]!;
    const side = { x: r.x - Math.sin(r.angle) * (r.width / 2 + 1.5), z: r.z + Math.cos(r.angle) * (r.width / 2 + 1.5) };
    const toward = unit(Math.sin(r.angle), 0, -Math.cos(r.angle));
    const d = g.hit({ x: side.x, y: r.lowY + 0.9, z: side.z }, toward, 3, R);
    expect(d).not.toBeNull();
    expect(d!).toBeLessThan(2);
  });
  it("is clear above the terrain", () => {
    expect(g.hit({ x: 0, y: 8, z: 0 }, unit(1, 0.2, 0), 7, R)).toBeNull();
  });
});

describe("mapBlockers", () => {
  it("is built from whichever map is given", () => {
    const tiny: MapDef = {
      ...MAP_1,
      walls: [{ x: 5, z: 0, angle: 0, halfLength: 1, halfThickness: 1, height: 4 }],
      ramps: [],
      border: undefined,
    };
    expect(mapBlockers(tiny)).toHaveLength(3);
    expect(mapBlockers(MAP_1)).toHaveLength(2 + MAP_1.walls.length);
    const d = clampCameraDistance({ x: 0, y: 1.5, z: 0 }, unit(1, 0, 0), 20, mapBlockers(tiny), R);
    expect(d).toBeCloseTo(4 - R);
  });
});
