import { describe, expect, it } from "vitest";
import { BIG_MAP_ID, DEFAULT_MAP_ID, MAPS, MAP_1, getMap, isMapId, suggestMapId } from "./index";

describe("map registry", () => {
  it("looks maps up by id and falls back to the default for unknown ids", () => {
    expect(getMap("map1")).toBe(MAP_1);
    expect(getMap("nope")).toBe(MAPS[DEFAULT_MAP_ID]);
    expect(isMapId("map1")).toBe(true);
    expect(isMapId("toString")).toBe(false);
    expect(isMapId(5)).toBe(false);
  });
  it("gives Map 1 a 3 minute default round", () => {
    expect(MAP_1.defaultRoundSeconds).toBe(180);
  });
});

describe("suggestMapId", () => {
  it("suggests the big map from 6 players when it is registered", () => {
    expect(suggestMapId(5, ["map1", BIG_MAP_ID])).toBe("map1");
    expect(suggestMapId(6, ["map1", BIG_MAP_ID])).toBe(BIG_MAP_ID);
    expect(suggestMapId(8, ["map1", BIG_MAP_ID])).toBe(BIG_MAP_ID);
  });
  it("suggests the default while the big map does not exist yet", () => {
    expect(suggestMapId(8, ["map1"])).toBe("map1");
  });
});
