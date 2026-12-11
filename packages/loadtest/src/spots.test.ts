import { describe, expect, it } from "vitest";
import { MAP_1, MAP_2, inOpening, groundHeight } from "@catchme/shared";
import { mapSpots } from "./spots";

describe("mapSpots", () => {
  it("finds openings on both maps, each one lined up with a real opening", () => {
    for (const map of [MAP_1, MAP_2]) {
      const { openings } = mapSpots(map);
      expect(openings.length).toBeGreaterThan(0);
      const pieces = [...map.walls, ...(map.cover ?? [])];
      for (const s of openings) {
        const base = groundHeight(map, s.x, s.z);
        expect(pieces.some((p) => inOpening(p, base, s.x, s.z, base))).toBe(true);
      }
    }
  });
});
