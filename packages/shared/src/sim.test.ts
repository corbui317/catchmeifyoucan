import { describe, expect, it } from "vitest";
import { MAP_1, groundHeight, runnerSpawns } from "./map";
import {
  MOVE_SPEED,
  NO_INPUT,
  PLAYER_RADIUS,
  TICK_DT,
  TICK_RATE,
  sanitizeInput,
  spawnState,
  stepPlayer,
  type PlayerState,
} from "./sim";

const CENTER: PlayerState = { x: 0, y: 0, z: 0 };

function run(ticks: number, input: { moveX: number; moveZ: number }, from: PlayerState = CENTER) {
  let s = from;
  for (let n = 0; n < ticks; n++) s = stepPlayer(s, input);
  return s;
}

/** Steer toward (tx, tz) until within 0.3 or out of ticks. */
function walkTo(from: PlayerState, tx: number, tz: number, maxTicks = TICK_RATE * 20): PlayerState {
  let s = from;
  for (let n = 0; n < maxTicks; n++) {
    const dx = tx - s.x;
    const dz = tz - s.z;
    if (Math.hypot(dx, dz) < 0.3) break;
    s = stepPlayer(s, { moveX: dx, moveZ: dz });
  }
  return s;
}

const onGround = (x: number, z: number): PlayerState => ({ x, z, y: groundHeight(MAP_1, x, z) });

describe("stepPlayer", () => {
  it("moves at MOVE_SPEED: one second of input travels MOVE_SPEED units", () => {
    const s = run(TICK_RATE, { moveX: 1, moveZ: 0 });
    expect(s.x).toBeCloseTo(MOVE_SPEED, 5);
    expect(s.z).toBeCloseTo(0, 5);
  });

  it("stands still with no input", () => {
    expect(run(100, NO_INPUT)).toEqual(CENTER);
  });

  it("does not move faster diagonally", () => {
    const s = run(TICK_RATE, { moveX: -1, moveZ: -1 });
    expect(Math.hypot(s.x, s.z)).toBeCloseTo(MOVE_SPEED, 5);
  });

  it("stays inside the arena boundary", () => {
    const s = run(TICK_RATE * 120, { moveX: 1, moveZ: 1 });
    expect(Math.hypot(s.x, s.z)).toBeLessThanOrEqual(MAP_1.outerRadius - PLAYER_RADIUS + 1e-6);
  });

  it("uses a fixed timestep by default", () => {
    expect(stepPlayer(CENTER, { moveX: 1, moveZ: 0 }).x).toBeCloseTo(MOVE_SPEED * TICK_DT, 10);
  });
});

describe("Map 1 terrain", () => {
  it("has three ring levels with the center lowest", () => {
    const ys = MAP_1.rings.map((r) => r.y) as [number, number, number];
    expect(ys[0]).toBeLessThan(ys[1]);
    expect(ys[1]).toBeLessThan(ys[2]);
    expect(groundHeight(MAP_1, 0, 0)).toBe(ys[0]);
  });

  it("lets a player walk up and down every ramp", () => {
    expect(MAP_1.ramps.length).toBeGreaterThanOrEqual(8);
    for (const r of MAP_1.ramps) {
      const dx = Math.cos(r.angle);
      const dz = Math.sin(r.angle);
      const half = r.length / 2;
      const bottom = { x: r.x - dx * (half + 0.5), z: r.z - dz * (half + 0.5) };
      const top = { x: r.x + dx * (half + 0.5), z: r.z + dz * (half + 0.5) };

      const up = walkTo(onGround(bottom.x, bottom.z), top.x, top.z);
      expect(up.y).toBeCloseTo(r.highY, 5);
      expect(Math.hypot(up.x - top.x, up.z - top.z)).toBeLessThan(0.5);

      const down = walkTo(up, bottom.x, bottom.z);
      expect(down.y).toBeCloseTo(r.lowY, 5);
    }
  });

  it("lets a player reach the outer ring from the center via the ramps", () => {
    const first = MAP_1.ramps[0]!;
    const second = MAP_1.ramps.find((r) => r.highY === MAP_1.rings[2]!.y)!;
    let s = walkTo(CENTER, first.x, first.z);
    s = walkTo(s, first.x + Math.cos(first.angle) * 6, first.z + Math.sin(first.angle) * 6);
    expect(s.y).toBeCloseTo(MAP_1.rings[1]!.y, 5);
    const dx = Math.cos(second.angle);
    const dz = Math.sin(second.angle);
    s = walkTo(s, second.x - dx * 3, second.z - dz * 3);
    s = walkTo(s, second.x + dx * 6, second.z + dz * 6);
    expect(s.y).toBeCloseTo(MAP_1.rings[2]!.y, 5);
  });

  it("blocks climbing a ring edge away from the ramps", () => {
    // Between the two inner ramps (at 0° and 90°), straight out from the center.
    const dir = Math.PI / 4;
    const s = run(TICK_RATE * 10, { moveX: Math.cos(dir), moveZ: Math.sin(dir) });
    expect(s.y).toBe(MAP_1.rings[0]!.y);
    expect(Math.hypot(s.x, s.z)).toBeLessThanOrEqual(MAP_1.rings[0]!.outerRadius);
  });

  it("blocks climbing the side of a ramp", () => {
    const r = MAP_1.ramps[0]!;
    const side = r.width / 2 + 1;
    const start = onGround(r.x - Math.sin(r.angle) * side, r.z + Math.cos(r.angle) * side);
    // Walk straight across into the ramp's flank.
    const s = run(TICK_RATE * 2, { moveX: Math.sin(r.angle), moveZ: -Math.cos(r.angle) }, start);
    expect(s.y).toBe(r.lowY);
  });
});

describe("Map 1 walls", () => {
  it("block movement from every side", () => {
    for (const w of MAP_1.walls) {
      const c = Math.cos(w.angle);
      const s = Math.sin(w.angle);
      // Approach the wall's center along its normal, from both faces, at ring height.
      for (const side of [-1, 1]) {
        const start = onGround(w.x - side * -s * 3, w.z - side * c * 3);
        const end = run(TICK_RATE * 3, { moveX: side * -s, moveZ: side * c }, start);
        const lateral = -(end.x - w.x) * s + (end.z - w.z) * c;
        // Never crossed to the far side of the wall center.
        expect(Math.sign(lateral)).toBe(-side);
        expect(Math.abs(lateral)).toBeGreaterThanOrEqual(w.halfThickness + PLAYER_RADIUS - 1e-6);
      }
    }
  });

  it("let a player slide along them", () => {
    const w = MAP_1.walls[0]!;
    const c = Math.cos(w.angle);
    const s = Math.sin(w.angle);
    const start = onGround(w.x - w.halfLength * 0.5 * c + s * 2, w.z - w.halfLength * 0.5 * s - c * 2);
    // Diagonal push into the wall: normal component blocked, tangential component kept.
    const end = run(10, { moveX: c - s, moveZ: s + c }, start);
    const along = (end.x - start.x) * c + (end.z - start.z) * s;
    expect(along).toBeGreaterThan(1);
  });
});

describe("Map 1 spawns", () => {
  it("places up to 8 runners evenly on the outer ring, clear of walls and ramps", () => {
    const outer = MAP_1.rings[2]!;
    for (let n = 1; n <= 8; n++) {
      const spawns = runnerSpawns(MAP_1, n);
      expect(spawns).toHaveLength(n);
      for (const p of spawns) {
        const radius = Math.hypot(p.x, p.z);
        expect(radius).toBeGreaterThanOrEqual(outer.innerRadius);
        expect(radius).toBeLessThanOrEqual(MAP_1.outerRadius - PLAYER_RADIUS);
        expect(groundHeight(MAP_1, p.x, p.z)).toBe(outer.y);
        // Spawning must not leave the player stuck: one step in any direction is not blocked by a wall.
        expect(stepPlayer(spawnState(p), NO_INPUT)).toEqual(spawnState(p));
      }
    }
  });

  it("puts the chaser at the center, on the lowest ring", () => {
    const s = spawnState(MAP_1.chaserSpawn);
    expect(s).toEqual(CENTER);
  });

  it("never spawns a runner overlapping a wall", () => {
    for (let n = 1; n <= 8; n++) {
      for (const p of runnerSpawns(MAP_1, n)) {
        const moved = run(1, { moveX: 1e-6, moveZ: 0 }, spawnState(p));
        expect(Math.hypot(moved.x - p.x, moved.z - p.z)).toBeLessThan(1e-3);
      }
    }
  });
});

describe("sanitizeInput", () => {
  it("replaces junk with zero and clamps length", () => {
    expect(sanitizeInput({ moveX: NaN, moveZ: Infinity })).toEqual({ moveX: 0, moveZ: 0 });
    expect(sanitizeInput(undefined)).toEqual({ moveX: 0, moveZ: 0 });
    const s = sanitizeInput({ moveX: 100, moveZ: 0 });
    expect(s.moveX).toBe(1);
  });
});
