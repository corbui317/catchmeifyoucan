import { describe, expect, it } from "vitest";
import { LobbyPractice } from "./lobby-practice";
import { TUNING } from "./config";
import { LOBBY_MAP, groundHeight, inOpening, coverBounds } from "./map";
import { PICKUP_TYPES, padSites } from "./pickups";

const onPad = () => {
  const s = padSites(LOBBY_MAP)[0]!;
  return new Map([["a", { x: s.x, y: s.y, z: s.z }]]);
};

describe("lobby room props", () => {
  it("has a ladder, a slide opening and one pad", () => {
    expect(LOBBY_MAP.ladders?.length).toBe(1);
    expect(LOBBY_MAP.cover?.some((c) => c.openings?.length)).toBe(true);
    expect(padSites(LOBBY_MAP)).toHaveLength(1);
  });

  it("keeps props and the pad clear of the spawn circle and each other", () => {
    const pad = padSites(LOBBY_MAP)[0]!;
    for (const c of LOBBY_MAP.cover!) {
      const b = coverBounds(c);
      expect(Math.hypot(b.x, b.z) - b.radius).toBeGreaterThan(LOBBY_MAP.runnerSpawnRadius - 2);
      expect(Math.hypot(b.x - pad.x, b.z - pad.z) - b.radius).toBeGreaterThan(TUNING.padRadius);
    }
    expect(groundHeight(LOBBY_MAP, pad.x, pad.z)).toBe(0);
  });

  it("puts the ladder at the foot of a walkable roof, not across the opening", () => {
    const l = LOBBY_MAP.ladders![0]!;
    expect(l.topY).toBeGreaterThan(l.baseY);
    const roofs = LOBBY_MAP.cover!.filter((c) => c.walkableTop);
    expect(roofs.length).toBeGreaterThan(0);
    for (const c of LOBBY_MAP.cover!) if (c.openings?.length) expect(inOpening(c, 0, l.x, l.z)).toBe(false);
  });
});

describe("LobbyPractice", () => {
  it("cycles every type, one per grab, whatever the odds", () => {
    const p = new LobbyPractice();
    const got: string[] = [];
    for (let i = 0; i < PICKUP_TYPES.length; i++) {
      const { taken } = p.step(onPad());
      got.push(...taken.map((t) => t.kind));
      p.items.clear();
      for (let t = 0; t < (TUNING.lobbyPadRefillSeconds + 0.1) * 30; t++) p.step(new Map());
    }
    expect(got).toEqual([...PICKUP_TYPES]);
  });

  it("applies power-ups and items, expires power-ups, and clears on request", () => {
    const p = new LobbyPractice();
    expect(p.step(onPad()).taken[0]!.kind).toBe(PICKUP_TYPES[0]);
    expect(p.powerUps.get("a")?.type).toBe(PICKUP_TYPES[0]);
    let expired: string[] = [];
    for (let i = 0; i < 60 * 30 && !expired.length; i++) expired = p.step(new Map()).expired;
    expect(expired).toEqual(["a"]);
    p.items.set("a", "pistol");
    expect(p.use("a", true, "pistol")).toBe(true);
    expect(p.items.has("a")).toBe(false);
    p.items.set("a", "pistol");
    p.powerUps.set("a", { type: "glide", left: 5 });
    p.clear();
    expect(p.items.size + p.powerUps.size).toBe(0);
    expect(p.pickups.pads[0]!.full).toBe(true);
  });
});
