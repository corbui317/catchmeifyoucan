import { describe, expect, it } from "vitest";
import {
  BIG_MAP_ID, DEFAULT_MAP_ID, MAPS, MAP_1, MAP_2, PLAYER_RADIUS, TUNING, distanceToCover, getMap, groundHeight, isMapId, pushOutOfCover, pushOutOfMapCover,
  runnerSpawns, suggestMapId,
} from "./index";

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

describe("Map 2 registration", () => {
  it("is registered as the big map with a 5 minute default round", () => {
    expect(getMap(BIG_MAP_ID)).toBe(MAP_2);
    expect(MAP_2.defaultRoundSeconds).toBe(300);
    expect(suggestMapId(6, Object.keys(MAPS))).toBe(BIG_MAP_ID);
    expect(suggestMapId(5, Object.keys(MAPS))).toBe("map1");
  });
  it("has a 6 tall rounded ring wall at radius 120", () => {
    expect(MAP_2.outerRadius).toBe(120);
    expect(MAP_2.border).toMatchObject({ innerRadius: 120, height: 6 });
  });
});

describe("Map 2 terrain", () => {
  const h = (r: number) => groundHeight(MAP_2, r, 0);
  it("is flat 0, slopes to 4, flat 4, slopes to 8, flat 8", () => {
    for (const r of [0, 20, 35]) expect(h(r)).toBe(0);
    expect(h(40)).toBeCloseTo(2);
    for (const r of [45, 60, 75]) expect(h(r)).toBe(4);
    expect(h(80)).toBeCloseTo(6);
    for (const r of [85, 100, 119]) expect(h(r)).toBe(8);
  });
  it("is radially symmetric and has no ramps", () => {
    expect(MAP_2.ramps).toEqual([]);
    expect(groundHeight(MAP_2, 0, 40)).toBeCloseTo(h(40));
    expect(groundHeight(MAP_2, -28.28, -28.28)).toBeCloseTo(h(40), 1);
  });
});

describe("Map 2 cover", () => {
  const cover = MAP_2.cover!;
  const nearest = (x: number, z: number) => Math.min(...cover.map((c) => Math.max(0, distanceToCover(c, x, z))));

  it("has about 70 pieces mixing pillars, arcs and rounded blocks", () => {
    expect(cover.length).toBeGreaterThanOrEqual(65);
    expect(cover.length).toBeLessThanOrEqual(75);
    for (const kind of ["pillar", "arc", "block"]) expect(cover.some((c) => c.kind === kind)).toBe(true);
  });

  it("keeps every walkable point, rim included, within 3 seconds of walking to cover", () => {
    const limit = 3 * TUNING.moveSpeed;
    for (let x = -119; x <= 119; x += 1) {
      for (let z = -119; z <= 119; z += 1) {
        if (Math.hypot(x, z) > 119) continue;
        expect(nearest(x, z), `(${x}, ${z})`).toBeLessThanOrEqual(limit);
      }
    }
  });

  it("is sparser on the outer terrace than in the middle", () => {
    const dense = (lo: number, hi: number) => cover.filter((c) => {
      const r = Math.hypot(...(c.kind === "arc" ? [c.radius, 0] : [c.x, c.z]) as [number, number]);
      return r >= lo && r < hi;
    }).length / (Math.PI * (hi * hi - lo * lo));
    expect(dense(85, 120)).toBeLessThan(dense(45, 75));
  });

  it("stands only on flat ground", () => {
    for (const c of cover) {
      const pts = c.kind === "arc"
        ? [c.startAngle, (c.startAngle + c.endAngle) / 2, c.endAngle].map((a) => ({ x: c.cx + Math.cos(a) * c.radius, z: c.cz + Math.sin(a) * c.radius }))
        : [{ x: c.x, z: c.z }];
      for (const p of pts) {
        const r = Math.hypot(p.x, p.z);
        expect(r < 33 || (r > 47 && r < 73) || r > 87).toBe(true);
      }
    }
  });

  it("keeps spawns clear of cover and the border: runners on the outer ring, chaser in the center", () => {
    for (const p of [...runnerSpawns(MAP_2, 8), MAP_2.chaserSpawn]) {
      expect(nearest(p.x, p.z)).toBeGreaterThan(PLAYER_RADIUS + 2);
    }
    for (const p of runnerSpawns(MAP_2, 8)) expect(Math.hypot(p.x, p.z)).toBeGreaterThan(85);
    expect(MAP_2.chaserSpawn).toEqual({ x: 0, z: 0 });
  });
});

describe("pushOutOfMapCover", () => {
  it("matches pushing against every piece in turn, while skipping distant ones", () => {
    for (let x = -118; x <= 118; x += 1.7) {
      for (let z = -118; z <= 118; z += 1.3) {
        let naive = { x, z };
        for (const piece of MAP_2.cover!) naive = pushOutOfCover(piece, naive.x, naive.z, PLAYER_RADIUS);
        const fast = pushOutOfMapCover(MAP_2, x, z, PLAYER_RADIUS);
        expect(fast.x).toBeCloseTo(naive.x, 9);
        expect(fast.z).toBeCloseTo(naive.z, 9);
      }
    }
  });
});

describe("Map 1 corridors at the bigger body", () => {
  type Seg = { ax: number; az: number; bx: number; bz: number; half: number };
  const segs: Seg[] = MAP_1.walls.map((w) => {
    const dx = Math.cos(w.angle) * w.halfLength;
    const dz = Math.sin(w.angle) * w.halfLength;
    return { ax: w.x - dx, az: w.z - dz, bx: w.x + dx, bz: w.z + dz, half: w.halfThickness };
  });
  const samples = (s: Seg) => Array.from({ length: 41 }, (_, i) => ({ x: s.ax + ((s.bx - s.ax) * i) / 40, z: s.az + ((s.bz - s.az) * i) / 40 }));
  const gap = (a: Seg, b: Seg) => {
    let d = Infinity;
    for (const p of samples(a)) for (const q of samples(b)) d = Math.min(d, Math.hypot(p.x - q.x, p.z - q.z));
    return d - a.half - b.half;
  };

  it("leaves every gap between walls either closed or wide enough for the body", () => {
    for (let i = 0; i < segs.length; i++) {
      for (let j = i + 1; j < segs.length; j++) {
        const g = gap(segs[i]!, segs[j]!);
        expect(g <= 0.01 || g >= 2 * PLAYER_RADIUS, `walls ${i} and ${j} leave a ${g.toFixed(2)} gap`).toBe(true);
      }
    }
  });

  it("leaves every wall far enough from the border for the body to pass", () => {
    const innerBorder = MAP_1.border!.innerRadius;
    for (const [i, s] of segs.entries()) {
      const farthest = Math.max(...samples(s).map((p) => Math.hypot(p.x, p.z))) + s.half;
      const g = innerBorder - farthest;
      expect(g <= 0.01 || g >= 2 * PLAYER_RADIUS, `wall ${i} leaves a ${g.toFixed(2)} gap to the border`).toBe(true);
    }
  });
});
