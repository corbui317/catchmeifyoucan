import { describe, expect, it } from "vitest";
import {
  LOBBY_MAP, NO_INPUT, STADIUM, TICK_DT, TUNING, createPlayerState, grappleTarget, lobbySpawn, spawnState,
  stepPlayer, surfaceHeight, wallTop, padSites, type MapDef, type PlayerInput, type PlayerState,
} from "./index";

const inp = (o: Partial<PlayerInput> = {}): PlayerInput => ({ ...NO_INPUT, ...o });
const MAP: MapDef = LOBBY_MAP;
const first = STADIUM.fieldHalfWidth + STADIUM.trackWidth;
const rowDepth = (STADIUM.halfWidth - STADIUM.wallThickness - first) / STADIUM.rows;

/** Walk `ticks` ticks with a fixed input, tapping jump whenever grounded when `hop` is set. */
function walk(start: PlayerState, ticks: number, move: Partial<PlayerInput>, hop = false, extra: (s: PlayerState, n: number) => Partial<PlayerInput> = () => ({})): PlayerState {
  let s = start;
  for (let n = 0; n < ticks; n++) {
    const grounded = s.y <= surfaceHeight(MAP, s.x, s.z, s.y) + 1e-6 && s.vy <= 0;
    s = stepPlayer(s, inp({ ...move, jump: hop && grounded, ...extra(s, n) }), TICK_DT, MAP);
  }
  return s;
}

describe("stadium layout", () => {
  it("is about 80 by 48, inside the circular border, and 13 s end to end", () => {
    expect(STADIUM.halfLength * 2).toBe(80);
    expect(STADIUM.halfWidth * 2).toBe(48);
    expect(Math.hypot(STADIUM.halfLength, STADIUM.halfWidth)).toBeLessThan(LOBBY_MAP.border!.innerRadius);
    expect((STADIUM.halfLength * 2) / TUNING.moveSpeed).toBeCloseTo(13, 0);
  });

  it("leaves about 19 units of floor behind each end zone, the field staying 40 by 20", () => {
    const behind = STADIUM.halfLength - STADIUM.wallThickness - STADIUM.fieldHalfLength;
    expect(behind).toBe(19);
    for (const x of [-1, 1]) expect(surfaceHeight(MAP, x * (STADIUM.fieldHalfLength + behind / 2), 0)).toBe(0);
    expect(STADIUM.endZoneDepth).toBe(5);
  });

  it("has a 40 by 20 flat field with a track around it", () => {
    expect(STADIUM.fieldHalfLength * 2).toBe(40);
    expect(STADIUM.fieldHalfWidth * 2).toBe(20);
    for (const [x, z] of [[0, 0], [19, 9], [-19, -9], [22, 0], [0, 11]] as const) expect(surfaceHeight(MAP, x, z)).toBe(0);
  });

  it("spawns 1 to 8 players at midfield, on the floor, clear of walls", () => {
    for (let count = 1; count <= 8; count++) {
      for (let i = 0; i < count; i++) {
        const p = lobbySpawn(i, count);
        expect(Math.hypot(p.x, p.z)).toBeLessThanOrEqual(3.01);
        expect(spawnState(p, MAP).y).toBe(0);
        const moved = stepPlayer(spawnState(p, MAP), inp(), TICK_DT, MAP);
        expect(Math.hypot(moved.x - p.x, moved.z - p.z)).toBeLessThan(0.01);
      }
    }
  });

  it("puts the practice props and the pad in the space behind the +x end zone", () => {
    const behindMin = STADIUM.fieldHalfLength + STADIUM.trackWidth;
    const behindMax = STADIUM.halfLength - STADIUM.wallThickness;
    const pad = padSites(MAP)[0]!;
    expect(pad.x).toBeGreaterThan(behindMin);
    expect(pad.x).toBeLessThan(behindMax);
    const props = MAP.cover!.filter((c) => c.kind === "block" && c.x > 0);
    expect(props).toHaveLength(2);
    for (const p of props) expect(p.kind === "block" && p.x > behindMin && p.x < behindMax).toBe(true);
  });

  it("lets a player walk from spawn to the pad", () => {
    const pad = padSites(MAP)[0]!;
    let s = spawnState({ x: 0, z: 0 }, MAP);
    for (let n = 0; n < 600; n++) {
      const dx = pad.x - s.x;
      const dz = pad.z - s.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.5) break;
      s = stepPlayer(s, inp({ moveX: dx / d, moveZ: dz / d }), TICK_DT, MAP);
    }
    expect(Math.hypot(s.x - pad.x, s.z - pad.z)).toBeLessThan(0.6);
  });
});

describe("bleachers", () => {
  const top = STADIUM.rows * STADIUM.rowRise;
  for (const side of [-1, 1]) {
    it(`can be climbed step by step by jumping (${side > 0 ? "+z" : "-z"} side)`, () => {
      // Walking without jumping stops at the first row.
      let s = createPlayerState({ x: 0, z: side * (first - 1) });
      s = walk(s, 90, { moveZ: side });
      expect(s.y).toBe(0);
      // Hopping toward the back climbs row after row to the top.
      s = createPlayerState({ x: 0, z: side * (first - 1) });
      const reached: number[] = [];
      s = walk(s, 240, { moveZ: side }, true, (p) => {
        if (p.vy === 0) reached.push(p.y);
        return {};
      });
      expect(Math.max(...reached)).toBeCloseTo(top, 1);
      expect(Math.abs(s.z)).toBeGreaterThan(STADIUM.halfWidth - STADIUM.wallThickness - rowDepth);
    });
  }

  it("has walkable tops that rise one row at a time", () => {
    for (let k = 0; k < STADIUM.rows; k++) {
      const z = first + rowDepth * (k + 0.5);
      expect(surfaceHeight(MAP, 0, z)).toBeCloseTo(STADIUM.rowRise * (k + 1));
      expect(surfaceHeight(MAP, 0, -z)).toBeCloseTo(STADIUM.rowRise * (k + 1));
    }
    expect(STADIUM.rowRise).toBeLessThan((TUNING.jumpVelocity ** 2) / (2 * TUNING.gravity));
  });
});

describe("walls and fences", () => {
  const tall = MAP.walls.filter((w) => !w.walkableTop && w.height === STADIUM.wallHeight);
  it("are taller than a double jump from the top row, and have no walkable tops", () => {
    const jump = (TUNING.jumpVelocity ** 2) / (2 * TUNING.gravity);
    expect(tall).toHaveLength(4);
    for (const w of tall) {
      expect(w.walkableTop).toBeUndefined();
      expect(wallTop(MAP, w)).toBeGreaterThan(STADIUM.rows * STADIUM.rowRise + 2 * jump + 3);
    }
  });

  /** Every way out: toward each wall and fence, from the top row too, with each kind of aerial move. */
  const starts = [
    { x: 0, z: STADIUM.halfWidth - STADIUM.wallThickness - 1.2, dir: { moveZ: 1 } },
    { x: 0, z: -(STADIUM.halfWidth - STADIUM.wallThickness - 1.2), dir: { moveZ: -1 } },
    { x: STADIUM.halfLength - 3, z: 0, dir: { moveX: 1 } },
    { x: -(STADIUM.halfLength - 3), z: 0, dir: { moveX: -1 } },
    { x: STADIUM.halfLength - 3, z: 9, dir: { moveX: 1, moveZ: 0.3 } },
  ];
  const moves = {
    "running": { sprint: false },
    "sprinting jumps": { sprint: true },
    "double jumps": { sprint: true, doubleJump: 1 },
    "gliding": { sprint: true, doubleJump: 1, glide: 1 },
  } as const;
  for (const [name, power] of Object.entries(moves)) {
    it(`stop ${name}`, () => {
      for (const st of starts) {
        const onTop = Math.abs(st.z) > first;
        let s = createPlayerState({
          x: st.x, z: st.z, y: onTop ? STADIUM.rows * STADIUM.rowRise : 0,
          ...("doubleJump" in power ? { doubleJump: 1 } : {}), ...("glide" in power ? { glide: 1 } : {}),
        });
        let jumpHeld = false;
        for (let n = 0; n < 240; n++) {
          // Press jump again in mid-air for the double jump and hold it to glide.
          const press = !jumpHeld || (s.vy < -1 && "glide" in power);
          jumpHeld = s.y > surfaceHeight(MAP, s.x, s.z, s.y) + 0.01;
          s = stepPlayer(s, inp({ ...st.dir, sprint: power.sprint, jump: n % 6 < 3 ? press : "glide" in power }), TICK_DT, MAP);
          expect(Math.abs(s.x)).toBeLessThanOrEqual(STADIUM.halfLength - STADIUM.wallThickness + 1e-6);
          expect(Math.abs(s.z)).toBeLessThanOrEqual(STADIUM.halfWidth - STADIUM.wallThickness + 1e-6);
        }
      }
    });
  }

  it("cannot be crossed by a grapple: it never lands a player on or past a wall", () => {
    const origins = [{ x: 0, y: STADIUM.rows * STADIUM.rowRise + TUNING.aimOriginHeight, z: 16 }, { x: 25, y: TUNING.aimOriginHeight, z: 0 }, { x: 0, y: TUNING.aimOriginHeight, z: -9 }];
    let hits = 0;
    for (const o of origins) {
      for (let a = 0; a < 360; a += 5) {
        for (let pitch = -0.4; pitch <= 1.2; pitch += 0.1) {
          const dir = { x: Math.cos(a * Math.PI / 180) * Math.cos(pitch), y: Math.sin(pitch), z: Math.sin(a * Math.PI / 180) * Math.cos(pitch) };
          const hit = grappleTarget(MAP, { origin: o, dir });
          if (!hit) continue;
          hits++;
          expect(Math.abs(hit.land.x)).toBeLessThan(STADIUM.halfLength - STADIUM.wallThickness + 0.01);
          expect(Math.abs(hit.land.z)).toBeLessThan(STADIUM.halfWidth - STADIUM.wallThickness + 0.01);
          // A landing on a roof is never on a wall or fence.
          if (hit.roof) expect(tall.some((w) => Math.abs(hit.land.x - w.x) < 0.1 && Math.abs(hit.land.z - w.z) < 0.1)).toBe(false);
        }
      }
    }
    // The sweep must actually latch onto things, or the checks above prove nothing.
    expect(hits).toBeGreaterThan(50);
  });

  it("can't be grappled at all, so no hang near the top lifts a player (and the camera) over", () => {
    const o = { x: 0, y: STADIUM.rows * STADIUM.rowRise + TUNING.aimOriginHeight, z: STADIUM.halfWidth - STADIUM.wallThickness - 0.8 };
    for (let pitch = 0; pitch <= 1.5; pitch += 0.05) {
      for (const dir of [
        { x: 0, y: Math.sin(pitch), z: Math.cos(pitch) }, // the back wall behind the top row
        { x: Math.cos(pitch), y: Math.sin(pitch), z: 0 }, // along the top row toward the end fence
      ]) {
        // Nothing else stands in the way up here, so every shot is a clean miss.
        expect(grappleTarget(MAP, { origin: o, dir })).toBeUndefined();
      }
    }
  });
});
