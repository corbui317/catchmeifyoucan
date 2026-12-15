import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { LOBBY_MAP, MAP_1, MAP_2, STADIUM } from "@catchme/shared";
import { buildMapMeshes } from "./map-view";
import { bleacherRowColor, buildStadiumPaint, stadiumPaintPlan, stadiumTrackPlan } from "./stadium-paint";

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
    const { slab, lanes } = stadiumTrackPlan();
    expect(Math.max(...slab.points.map((p) => p.z))).toBeCloseTo(STADIUM.fieldHalfWidth + STADIUM.trackWidth);
    expect(new Set(lanes.map((l) => l.lane))).toEqual(new Set([1, 2, 3]));
  });

  it("stays on the floor inside the stadium", () => {
    const { slab, lanes } = stadiumTrackPlan();
    for (const p of [...slab.points, ...lanes.flatMap((l) => l.points)]) {
      expect(Math.abs(p.x)).toBeLessThanOrEqual(STADIUM.halfLength);
      expect(Math.abs(p.z)).toBeLessThanOrEqual(STADIUM.halfWidth);
    }
    for (const r of stadiumPaintPlan()) {
      expect(Math.abs(r.x) + r.w / 2).toBeLessThanOrEqual(STADIUM.halfLength);
      expect(Math.abs(r.z) + r.d / 2).toBeLessThanOrEqual(STADIUM.halfWidth);
    }
  });
});

describe("stadium track", () => {
  const outerX = STADIUM.fieldHalfLength + STADIUM.trackWidth;
  const outerZ = STADIUM.fieldHalfWidth + STADIUM.trackWidth;
  /** How far a point is from the outer rectangle's nearest corner. */
  const cornerGap = (p: { x: number; z: number }) => Math.hypot(outerX - Math.abs(p.x), outerZ - Math.abs(p.z));
  // A corner of radius r is cut back from the sharp corner by r * (sqrt 2 - 1) along the diagonal.
  const cut = STADIUM.trackCornerRadius * (Math.SQRT2 - 1) - 0.05;

  it("has rounded outer corners, straight sides and reaches the full track size", () => {
    const { slab } = stadiumTrackPlan();
    expect(Math.max(...slab.points.map((p) => Math.abs(p.x)))).toBeCloseTo(outerX);
    expect(Math.max(...slab.points.map((p) => Math.abs(p.z)))).toBeCloseTo(outerZ);
    expect(Math.min(...slab.points.map(cornerGap))).toBeGreaterThan(cut);
    // The sides still run straight out to the full width and length.
    expect(slab.points.some((p) => Math.abs(p.x) > outerX - 1e-6 && Math.abs(p.z) < STADIUM.fieldHalfWidth)).toBe(true);
    expect(slab.points.some((p) => Math.abs(p.z) > outerZ - 1e-6 && Math.abs(p.x) < STADIUM.fieldHalfLength)).toBe(true);
  });

  it("curves every lane line around the corners in a smooth, closed loop", () => {
    const { lanes } = stadiumTrackPlan();
    expect(lanes).toHaveLength(3);
    // The outermost line follows the track's rounded edge.
    const outer = lanes.find((l) => l.lane === 3)!.points;
    expect(Math.max(...outer.map((p) => Math.abs(p.x)))).toBeCloseTo(outerX);
    expect(Math.min(...outer.map(cornerGap))).toBeGreaterThan(cut);
    for (const { points, lane } of lanes) {
      expect(points[0]).toEqual(points.at(-1));
      // Rounded all the way: no turn between neighbouring pieces is sharper than a few degrees.
      for (let i = 1; i + 1 < points.length; i++) {
        const [a, b, c] = [points[i - 1]!, points[i]!, points[i + 1]!];
        const turn = Math.abs(Math.atan2(c.z - b.z, c.x - b.x) - Math.atan2(b.z - a.z, b.x - a.x));
        expect(Math.min(turn, 2 * Math.PI - turn), `lane ${lane} point ${i}`).toBeLessThan(0.2);
      }
    }
  });

  it("keeps every lane line clear of the field's lines, corners included", () => {
    const { lanes } = stadiumTrackPlan();
    /** Distance from a point to the field rectangle (0 on or inside it). */
    const toField = (p: { x: number; z: number }) =>
      Math.hypot(Math.max(Math.abs(p.x) - STADIUM.fieldHalfLength, 0), Math.max(Math.abs(p.z) - STADIUM.fieldHalfWidth, 0));
    for (const { points } of lanes) for (const p of points) expect(toField(p)).toBeGreaterThan(0.3);
  });

  it("leaves the field and the end zones rectangles", () => {
    const plan = stadiumPaintPlan();
    const field = plan.find((r) => r.layer === 1)!;
    expect([field.w, field.d]).toEqual([STADIUM.fieldHalfLength * 2, STADIUM.fieldHalfWidth * 2]);
    for (const zone of plan.filter((r) => r.layer === 2 && r.w === STADIUM.endZoneDepth)) expect(zone.d).toBe(STADIUM.fieldHalfWidth * 2);
  });

  it("draws the track slab and lane lines into the lobby's paint", () => {
    const colors = new Set(buildStadiumPaint(LOBBY_MAP).children.map((c) => ((c as THREE.Mesh).material as THREE.MeshToonMaterial).color.getHex()));
    expect(colors.has(0xe07a5f)).toBe(true); // track
    expect(colors.has(0xffffff)).toBe(true); // lines
  });
});

describe("bleachers", () => {
  const rows = LOBBY_MAP.walls.filter((w) => w.walkableTop).sort((a, b) => a.height - b.height);

  it("paint the stepped rows in two alternating grays", () => {
    expect(rows).toHaveLength(STADIUM.rows * 2);
    const colors = rows.filter((w) => w.z > 0).map((w) => bleacherRowColor(LOBBY_MAP, w)!);
    expect(new Set(colors).size).toBe(2);
    colors.forEach((c, k) => expect(c).toBe(colors[k % 2]));
    expect(colors[0]).not.toBe(colors[1]);
    for (const c of colors) {
      const [r, g, b] = [(c >> 16) & 255, (c >> 8) & 255, c & 255];
      expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(24); // gray, not tinted
    }
    // Both sides are painted the same way, row for row.
    for (const w of rows.filter((x) => x.z < 0)) {
      const mirror = rows.find((x) => x.z === -w.z && x.height === w.height)!;
      expect(bleacherRowColor(LOBBY_MAP, w)).toBe(bleacherRowColor(LOBBY_MAP, mirror));
    }
  });

  it("leave the back walls and end fences as they are", () => {
    for (const w of LOBBY_MAP.walls.filter((x) => !x.walkableTop)) expect(bleacherRowColor(LOBBY_MAP, w)).toBeUndefined();
  });

  it("render in those grays, with the back walls still purple", () => {
    const lobby = buildMapMeshes(LOBBY_MAP);
    const hexes = new Map<number, number>();
    lobby.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshToonMaterial | undefined;
      if (m?.color) hexes.set(m.color.getHex(), (hexes.get(m.color.getHex()) ?? 0) + 1);
    });
    // Five rows a side: rows 1, 3 and 5 light, rows 2 and 4 mid, on both sides.
    expect(hexes.get(0xcfd2d6)).toBe(6);
    expect(hexes.get(0x9ca1a8)).toBe(4);
    expect(hexes.get(0x9b5de5)).toBeGreaterThan(0); // the back walls and end fences
  });

  it("only exist in the lobby", () => {
    for (const map of [MAP_1, MAP_2]) for (const w of map.walls) expect(bleacherRowColor(map, w)).toBeUndefined();
  });
});
