import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { LOBBY_MAP, MAP_1, MAP_2, STADIUM } from "@catchme/shared";
import { buildMapMeshes } from "./map-view";
import { buildStadiumPaint, stadiumPaintPlan } from "./stadium-paint";

const paintOf = (root: THREE.Object3D) => root.children.find((c) => c.name === "stadium-paint");

describe("stadium paint", () => {
  it("is built for the lobby only", () => {
    expect(buildStadiumPaint(LOBBY_MAP).children.length).toBeGreaterThan(0);
    for (const map of [MAP_1, MAP_2]) {
      expect(buildStadiumPaint(map).children).toHaveLength(0);
      expect(paintOf(buildMapMeshes(map))).toBeUndefined();
    }
    const lobby = buildMapMeshes(LOBBY_MAP);
    expect(paintOf(lobby)).toBeDefined();
  });

  it("paints two differently colored end zones, yard lines and a track with lane lines", () => {
    const plan = stadiumPaintPlan();
    const zones = plan.filter((r) => r.layer === 2 && r.w === STADIUM.endZoneDepth);
    expect(zones).toHaveLength(2);
    expect(zones[0]!.color).not.toBe(zones[1]!.color);
    expect(Math.sign(zones[0]!.x)).toBe(-Math.sign(zones[1]!.x));
    expect(plan.filter((r) => r.layer === 3 && r.d === STADIUM.fieldHalfWidth * 2).length).toBeGreaterThanOrEqual(10);
    expect(plan.some((r) => r.layer === 4)).toBe(true); // yard numbers
    const track = plan.find((r) => r.layer === 0)!;
    expect(track.d / 2).toBe(STADIUM.fieldHalfWidth + STADIUM.trackWidth);
    expect(plan.filter((r) => r.layer === 2 && r.w > 10).length).toBeGreaterThanOrEqual(6); // lane frames
  });

  it("stays on the floor inside the stadium", () => {
    for (const r of stadiumPaintPlan()) {
      expect(Math.abs(r.x) + r.w / 2).toBeLessThanOrEqual(STADIUM.halfLength);
      expect(Math.abs(r.z) + r.d / 2).toBeLessThanOrEqual(STADIUM.halfWidth);
    }
  });
});
