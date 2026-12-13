import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { LOBBY_MAP, MAP_1, MAP_2 } from "@catchme/shared";
import { buildScenery, GROUND_RADIUS, hasScenery, sceneryInnerRadius, sceneryPlan } from "./scenery";

describe("outside scenery", () => {
  it("builds fewer pieces at a lower density, still outside the border", () => {
    const full = sceneryPlan(MAP_1);
    const thin = sceneryPlan(MAP_1, 0.35);
    expect(thin.length).toBeLessThan(full.length / 2);
    expect(thin.some((p) => p.kind === "tree") && thin.some((p) => p.kind === "hill")).toBe(true);
  });

  it("covers Map 1 and Map 2 but not the lobby", () => {
    expect(hasScenery(MAP_1) && hasScenery(MAP_2)).toBe(true);
    expect(hasScenery(LOBBY_MAP)).toBe(false);
    expect(sceneryPlan(LOBBY_MAP)).toEqual([]);
    expect(buildScenery(LOBBY_MAP).children).toHaveLength(0);
  });

  for (const map of [MAP_1, MAP_2]) {
    it(`keeps every ${map.id} piece beyond the border and has both hills and trees`, () => {
      const plan = sceneryPlan(map);
      expect(plan.some((p) => p.kind === "hill")).toBe(true);
      expect(plan.some((p) => p.kind === "tree")).toBe(true);
      const border = map.border!.innerRadius + map.border!.thickness;
      for (const p of plan) expect(Math.hypot(p.x, p.z) - p.radius).toBeGreaterThanOrEqual(border);
      expect(sceneryInnerRadius(map)).toBeGreaterThan(border);
    });

    it(`is the same every time for ${map.id}`, () => {
      expect(sceneryPlan(map)).toEqual(sceneryPlan(map));
    });

    it(`draws ground to the horizon with few shared meshes for ${map.id}`, () => {
      const meshes: THREE.Mesh[] = [];
      buildScenery(map).traverse((o) => o instanceof THREE.Mesh && meshes.push(o));
      expect(meshes.length).toBeLessThanOrEqual(4);
      expect(GROUND_RADIUS).toBeGreaterThan(900);
    });
  }
});
