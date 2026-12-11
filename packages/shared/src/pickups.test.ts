import { describe, expect, it } from "vitest";
import {
  DEFAULT_ODDS, PICKUP_TYPES, MAP_1, MAP_2, PLAYER_RADIUS, PickupField, TUNING, groundHeight, padSites, pushOutOfMapCover, pushOutOfWall, rollPickup,
} from "./index";

describe("pad sites", () => {
  it("puts about 4 pads on Map 1 and about 12 on Map 2", () => {
    expect(padSites(MAP_1)).toHaveLength(4);
    expect(padSites(MAP_2)).toHaveLength(12);
  });

  for (const map of [MAP_1, MAP_2]) {
    describe(map.id, () => {
      const sites = padSites(map);
      it("keeps pads off walls, cover and the border, on flat ground", () => {
        for (const s of sites) {
          const clear = TUNING.padRadius;
          let p = { x: s.x, z: s.z };
          for (const w of map.walls) p = pushOutOfWall(w, p.x, p.z, clear);
          p = pushOutOfMapCover(map, p.x, p.z, clear);
          expect(p).toEqual({ x: s.x, z: s.z });
          expect(Math.hypot(s.x, s.z)).toBeLessThan((map.border?.innerRadius ?? map.outerRadius) - clear);
          expect(s.y).toBeCloseTo(groundHeight(map, s.x, s.z));
          for (let a = 0; a < 8; a++) {
            const h = groundHeight(map, s.x + Math.cos(a) * clear, s.z + Math.sin(a) * clear);
            expect(Math.abs(h - s.y)).toBeLessThan(0.01);
          }
        }
      });
      it("keeps pads away from the chaser spawn and from each other", () => {
        for (const s of sites) {
          expect(Math.hypot(s.x - map.chaserSpawn.x, s.z - map.chaserSpawn.z)).toBeGreaterThanOrEqual(10);
        }
        let nearest = Infinity;
        sites.forEach((a, i) => sites.forEach((b, j) => {
          if (i < j) nearest = Math.min(nearest, Math.hypot(a.x - b.x, a.z - b.z));
        }));
        expect(nearest).toBeGreaterThanOrEqual(map === MAP_1 ? 14 : 20);
      });
    });
  }
});

describe("rolling a pickup", () => {
  it("picks by weight and treats a 0 weight as absent", () => {
    expect(rollPickup({ doubleJump: 1 }, () => 0.99)).toBe("doubleJump");
    expect(rollPickup({ doubleJump: 0 }, () => 0.5)).toBeUndefined();
    expect(rollPickup({ glide: 1 }, () => 0.5)).toBe("glide");
    expect(rollPickup({ invulnerable: 1 }, () => 0.5)).toBe("invulnerable");
  });
  it("rolls all three power-ups, the pistol, the grapple and the smoke bomb from the default odds", () => {
    const seen = [0.1, 0.25, 0.4, 0.55, 0.7, 0.9].map((r) => rollPickup(DEFAULT_ODDS, () => r));
    expect(seen).toEqual(["doubleJump", "glide", "invulnerable", "pistol", "grapple", "smoke"]);
  });
});

describe("pickup field", () => {
  const sites = [{ x: 0, y: 0, z: 0 }, { x: 20, y: 0, z: 0 }];
  const make = () => new PickupField(sites, { doubleJump: 1 }, () => 0.5);

  it("starts with every pad full and rolled", () => {
    const f = make();
    expect(f.pads.every((p) => p.full && p.kind === "doubleJump")).toBe(true);
  });

  it("gives a touched pad to one player, the nearest, and empties it", () => {
    const f = make();
    const taken = f.collect(new Map([["far", { x: 1, y: 0, z: 0 }], ["near", { x: 0.2, y: 0, z: 0 }]]));
    expect(taken).toEqual([{ playerId: "near", padIndex: 0, kind: "doubleJump" }]);
    expect(f.pads[0]!.full).toBe(false);
    expect(f.pads[0]!.refillLeft).toBe(TUNING.padRefillSeconds);
    expect(f.collect(new Map([["far", { x: 1, y: 0, z: 0 }]]))).toEqual([]);
  });

  it("breaks an exact tie by player order, so the result is the same on every run", () => {
    const f = make();
    const taken = f.collect(new Map([["a", { x: 1, y: 0, z: 0 }], ["b", { x: -1, y: 0, z: 0 }]]));
    expect(taken.map((t) => t.playerId)).toEqual(["a"]);
  });

  it("gives a player standing on two pads only one of them", () => {
    const f = new PickupField([{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }], { doubleJump: 1 }, () => 0.5);
    const taken = f.collect(new Map([["a", { x: 0.4, y: 0, z: 0 }]]));
    expect(taken).toHaveLength(1);
    expect(f.pads.filter((p) => p.full)).toHaveLength(1);
  });

  it("ignores players on another level or out of reach", () => {
    const f = make();
    expect(f.collect(new Map([["up", { x: 0, y: 4, z: 0 }], ["far", { x: 5, y: 0, z: 0 }]]))).toEqual([]);
  });

  it("refills 30 s after it was taken with a fresh roll", () => {
    const f = make();
    f.collect(new Map([["a", { x: 0, y: 0, z: 0 }]]));
    f.step(TUNING.padRefillSeconds - 0.1);
    expect(f.pads[0]!.full).toBe(false);
    f.step(0.1);
    expect(f.pads[0]!.full).toBe(true);
    expect(f.pads[0]!.refillLeft).toBe(0);
  });

  it("reset fills every pad", () => {
    const f = make();
    f.collect(new Map([["a", { x: 0, y: 0, z: 0 }]]));
    f.reset();
    expect(f.pads.every((p) => p.full)).toBe(true);
  });
});

describe("cycling pads", () => {
  it("goes through every pickup type in order, ignoring odds, and starts over on reset", () => {
    const field = new PickupField([{ x: 0, y: 0, z: 0 }], { glide: 1 }, () => 0.5, { cycle: true, refillSeconds: 1 });
    const seen: string[] = [];
    for (let i = 0; i < PICKUP_TYPES.length; i++) {
      seen.push(field.pads[0]!.kind);
      field.collect(new Map([["a", { x: 0, y: 0, z: 0 }]]));
      field.step(1);
    }
    expect(seen).toEqual([...PICKUP_TYPES]);
    expect(field.pads[0]!.kind).toBe(PICKUP_TYPES[0]);
    field.collect(new Map([["a", { x: 0, y: 0, z: 0 }]]));
    field.reset();
    expect(field.pads[0]!.kind).toBe(PICKUP_TYPES[0]);
  });
});
