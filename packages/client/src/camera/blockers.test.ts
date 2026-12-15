import { describe, expect, it } from "vitest";
import {
  COURSE, LOBBY_MAP, MAP_1, MAP_2, NO_INPUT, PLAYER_SCALE, STADIUM, TICK_DT, coverBounds, createPlayerState, grappleTarget, groundHeight, stepPlayer, TUNING,
  type CoverDef, type MapDef,
} from "@catchme/shared";
import { mapBlockers, wallBlocker, borderBlocker, groundBlocker, coverBlocker } from "./blockers";
import { clampCameraDistance, type Vec3 } from "./collision";
import { CAMERA_DISTANCE, CAMERA_RADIUS, MAX_PITCH } from "./orbit";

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

describe("round cover shapes", () => {
  const pillar: CoverDef = { kind: "pillar", x: 10, z: 0, radius: 1.5, height: 4 };
  const arc: CoverDef = { kind: "arc", cx: 0, cz: 0, radius: 10, startAngle: -0.4, endAngle: 0.4, halfThickness: 0.6, height: 3.5 };
  const block: CoverDef = { kind: "block", x: 10, z: 0, angle: Math.PI / 4, halfX: 3, halfZ: 1.5, cornerRadius: 0.8, height: 3.5 };
  const o = { x: 0, y: 1.5, z: 0 };

  it("stops the camera in front of a pillar, at its true round surface", () => {
    const d = clampCameraDistance(o, unit(1, 0, 0), 20, [coverBlocker(pillar, 0)], R);
    expect(d).toBeCloseTo(10 - 1.5 - R, 1);
    // Just outside the round surface the ray passes; just inside it, it is blocked.
    expect(coverBlocker(pillar, 0).hit({ x: 0, y: 1.5, z: 1.5 + R + 0.05 }, unit(1, 0, 0), 20, R)).toBeNull();
    expect(coverBlocker(pillar, 0).hit({ x: 0, y: 1.5, z: 1.5 + R - 0.05 }, unit(1, 0, 0), 20, R)).not.toBeNull();
    expect(coverBlocker(pillar, 0).hit({ x: 8.7, y: 1.5, z: 2.2 }, unit(0, 0, 1), 2, R)).toBeNull();
  });

  it("stops the camera at a curved wall's outer face and passes beside its ends", () => {
    const b = coverBlocker(arc, 0);
    expect(clampCameraDistance(o, unit(1, 0, 0), 20, [b], R)).toBeCloseTo(10 - 0.6 - R, 1);
    // Through the gap beside the arc's end (the arc spans only about +-23 degrees).
    expect(b.hit(o, unit(0, 0, 1), 20, R)).toBeNull();
    expect(b.hit({ x: 9, y: 1.5, z: 8 }, unit(1, 0, 0), 5, R)).toBeNull();
  });

  it("stops the camera at a rounded block's rotated face and corner", () => {
    const b = coverBlocker(block, 0);
    const d = clampCameraDistance(o, unit(1, 0, 0), 20, [b], R);
    expect(d).toBeGreaterThan(5);
    expect(d).toBeLessThan(10);
    // The empty bounding-box corner of the rotated block is clear.
    expect(b.hit({ x: 12.4, y: 1.5, z: -2.6 }, unit(0, 0, 1), 0.5, 0.05)).toBeNull();
  });

  it("lets the camera pass over the top of a piece but not through its roof", () => {
    const b = coverBlocker(pillar, 0);
    expect(b.hit({ x: 0, y: 8, z: 0 }, unit(1, 0, 0), 20, R)).toBeNull();
    const down = b.hit({ x: 6, y: 8, z: 0 }, unit(1, -1, 0), 20, R);
    expect(down).not.toBeNull();
    expect(down!).toBeGreaterThan(2);
  });

  it("raises a piece standing on a terrace to the terrace's height", () => {
    const high = coverBlocker({ kind: "pillar", x: 10, z: 0, radius: 1.5, height: 4 }, 8);
    expect(high.hit({ x: 0, y: 9, z: 0 }, unit(1, 0, 0), 20, R)).not.toBeNull();
    expect(high.hit({ x: 0, y: 1, z: 0 }, unit(1, 0, 0), 20, R)).toBeNull();
  });

  it("builds every Map 2 cover piece, the border and the terrain into mapBlockers", () => {
    expect(mapBlockers(MAP_2).length).toBe(2 + MAP_2.cover!.length + MAP_2.ladders!.length);
  });
});

describe("Map 2 slopes", () => {
  const g = groundBlocker(MAP_2);
  it("blocks the camera dipping into a slope", () => {
    // Height on the lower slope at r=40 is 2: a camera aimed down at it must stop above it.
    const hit = g.hit({ x: 40, y: 6, z: 0 }, unit(0, -1, 0), 10, R);
    expect(hit).not.toBeNull();
    expect(6 - hit!).toBeGreaterThan(2);
    expect(6 - hit!).toBeLessThan(2 + R + 0.6);
  });
  it("blocks a camera pushed horizontally into the rising ground", () => {
    expect(g.hit({ x: 38, y: 1.2, z: 0 }, unit(1, 0, 0), 10, R)).not.toBeNull();
  });
});

describe("pieces with openings", () => {
  const gap = { center: 0, halfWidth: 1.25, clearance: 1 };
  const wall = { x: 10, z: 0, angle: Math.PI / 2, halfLength: 5, halfThickness: 0.5, height: 3, openings: [gap] };

  it("keeps the camera out of the wall even straight through an opening", () => {
    const d = clampCameraDistance({ x: 0, y: 0.5, z: 0 }, unit(1, 0, 0), 20, [wallBlocker(wall, 0)], R);
    expect(d).toBeLessThan(10);
  });
  it("stops the camera at every opening on both maps", () => {
    for (const map of [MAP_1, MAP_2]) {
      const blockers = mapBlockers(map);
      const pieces = [...map.walls, ...(map.cover ?? [])].filter((p) => p.openings?.length);
      expect(pieces.length).toBeGreaterThan(0);
      for (const p of pieces) {
        const at = "kind" in p ? coverBounds(p) : p;
        const dir = unit(at.x, 0, at.z); // from the centre of the arena out through the piece
        const d = clampCameraDistance({ x: 0, y: groundHeight(map, at.x, at.z) + 0.5, z: 0 }, dir, Math.hypot(at.x, at.z) + 5, blockers, R);
        expect(d, `${"kind" in p ? p.kind : "wall"} at ${at.x.toFixed(0)},${at.z.toFixed(0)}`).toBeLessThan(Math.hypot(at.x, at.z) + 5 - 0.5);
      }
    }
  });
});

describe("ladders and roofs", () => {
  const ladder = MAP_2.ladders![0]!;
  const n = { x: Math.cos(ladder.angle), z: Math.sin(ladder.angle) };
  const mid = ladder.baseY + 1.5;
  it("blocks the camera in front of a ladder rather than inside its rungs", () => {
    const b = mapBlockers(MAP_2);
    // From beside the ladder, looking along the face's normal into it.
    const from = { x: ladder.x + n.x * 4, y: mid, z: ladder.z + n.z * 4 };
    const d = clampCameraDistance(from, unit(-n.x, 0, -n.z), 6, b, R);
    expect(d).toBeLessThan(4);
  });
  it("lets the camera pass beside the ladder's rails", () => {
    const b = mapBlockers({ ...MAP_2, cover: [] });
    const side = { x: -n.z, z: n.x };
    const from = { x: ladder.x + n.x * 1 + side.x * 2, y: mid, z: ladder.z + n.z * 1 + side.z * 2 };
    expect(clampCameraDistance(from, unit(side.x, 0, side.z), 3, b.filter((_, i) => i >= 2), R)).toBe(3);
  });
  it("keeps the camera above a roof when looking down at it from outside", () => {
    const piece = MAP_2.cover![0]!;
    const at = { x: (piece as { x?: number }).x ?? 0, z: (piece as { z?: number }).z ?? 0 };
    const b = coverBlocker(piece, 0);
    expect(b.hit({ x: at.x, y: piece.height - 0.2, z: at.z }, unit(0, 1, 0), 3, R)).not.toBeNull();
  });
});

describe("lobby stadium", () => {
  it("never lets the camera rise above the walls, even after a double jump from the top row", () => {
    // Highest the feet get: a jump and an air jump from the top bleacher row (the walls can't be grappled).
    let s = createPlayerState({ x: 0, z: STADIUM.halfWidth - STADIUM.wallThickness - 0.8, y: STADIUM.rows * STADIUM.rowRise, doubleJump: 1 });
    let peak = s.y;
    let airJumpAt = -1;
    for (let n = 0; n < 120; n++) {
      // Jump, let go, then air jump at the top of the first jump.
      if (airJumpAt < 0 && n > 3 && s.vy <= 0) airJumpAt = n;
      const jump = n < 3 || (airJumpAt >= 0 && n < airJumpAt + 3);
      s = stepPlayer(s, { ...NO_INPUT, jump }, TICK_DT, LOBBY_MAP);
      peak = Math.max(peak, s.y);
    }
    expect(peak).toBeGreaterThan(STADIUM.rows * STADIUM.rowRise + 2); // both jumps happened
    const cameraTop = peak + 1.5 * PLAYER_SCALE + CAMERA_DISTANCE * Math.sin(MAX_PITCH) + CAMERA_RADIUS;
    expect(cameraTop).toBeLessThan(STADIUM.wallHeight);
  });

  const cameraAbove = (feetY: number) => feetY + 1.5 * PLAYER_SCALE + CAMERA_DISTANCE * Math.sin(MAX_PITCH) + CAMERA_RADIUS;
  const courseTop = Math.max(COURSE.ledgeHeight, COURSE.grappleHeight, COURSE.topHeight);
  const courseZ = COURSE.ladderBlockZ + COURSE.platformHalfZ + COURSE.gap + 3 * COURSE.platformHalfZ + 4 * COURSE.platformHalfZ;

  it("keeps the camera under the walls from the top of the course, even after a double jump", () => {
    // Standing on the highest platform, a jump and an air jump.
    let s = createPlayerState({ x: -35, z: courseZ, y: courseTop, doubleJump: 1 });
    let peak = s.y;
    let airJumpAt = -1;
    for (let n = 0; n < 120; n++) {
      if (airJumpAt < 0 && n > 3 && s.vy <= 0) airJumpAt = n;
      s = stepPlayer(s, { ...NO_INPUT, jump: n < 3 || (airJumpAt >= 0 && n < airJumpAt + 3) }, TICK_DT, LOBBY_MAP);
      peak = Math.max(peak, s.y);
    }
    expect(peak).toBeGreaterThan(courseTop + 2); // both jumps happened
    expect(cameraAbove(peak)).toBeLessThan(STADIUM.wallHeight);
  });

  it("keeps the camera under the walls from the top of the course after a grapple", () => {
    // A grapple only lands on a roof, and nothing in the stadium is higher than the course's top.
    const o = { x: -35, y: courseTop + TUNING.aimOriginHeight, z: courseZ };
    let highest = 0;
    for (let a = 0; a < 360; a += 5) {
      for (let pitch = -0.6; pitch <= 1.3; pitch += 0.1) {
        const dir = { x: Math.cos(a * Math.PI / 180) * Math.cos(pitch), y: Math.sin(pitch), z: Math.sin(a * Math.PI / 180) * Math.cos(pitch) };
        const hit = grappleTarget(LOBBY_MAP, { origin: o, dir });
        if (hit) highest = Math.max(highest, hit.land.y);
      }
    }
    expect(highest).toBeGreaterThan(0); // the sweep latched onto something
    expect(highest).toBeLessThanOrEqual(courseTop + 1e-6);
    // Landed on the top, then a double jump: the camera is still under the walls.
    expect(cameraAbove(highest + 2 * (TUNING.jumpVelocity ** 2) / (2 * TUNING.gravity))).toBeLessThan(STADIUM.wallHeight);
  });

  const blockers = mapBlockers(LOBBY_MAP);
  const pitchMax = 1.3;
  /** Camera pivot positions: floor, mid bleachers and the top row on each side, plus both ends. */
  const pivots: Vec3[] = [
    { x: 0, y: 2.25, z: 0 },
    { x: 0, y: 2.25 + STADIUM.rows * STADIUM.rowRise, z: STADIUM.halfWidth - STADIUM.wallThickness - 0.8 },
    { x: 0, y: 2.25 + STADIUM.rows * STADIUM.rowRise, z: -(STADIUM.halfWidth - STADIUM.wallThickness - 0.8) },
    { x: STADIUM.halfLength - STADIUM.wallThickness - 0.8, y: 2.25, z: 0 },
    { x: -(STADIUM.halfLength - STADIUM.wallThickness - 0.8), y: 2.25, z: 0 },
  ];
  it("never lets the camera past the walls or fences, at any angle or height", () => {
    const reach = 7 * 1.5;
    for (const o of pivots) {
      for (let yaw = 0; yaw < 360; yaw += 10) {
        for (let pitch = -0.2; pitch <= pitchMax; pitch += 0.1) {
          const c = Math.cos(pitch);
          const dir = { x: Math.sin((yaw * Math.PI) / 180) * c, y: Math.sin(pitch), z: Math.cos((yaw * Math.PI) / 180) * c };
          const d = clampCameraDistance(o, dir, reach, blockers, CAMERA_RADIUS);
          expect(Math.abs(o.x + dir.x * d)).toBeLessThanOrEqual(STADIUM.halfLength - STADIUM.wallThickness + 1e-6);
          expect(Math.abs(o.z + dir.z * d)).toBeLessThanOrEqual(STADIUM.halfWidth - STADIUM.wallThickness + 1e-6);
        }
      }
    }
  });
});
