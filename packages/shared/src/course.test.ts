import { describe, expect, it } from "vitest";
import {
  COURSE, LOBBY_MAP, NO_INPUT, STADIUM, TICK_DT, TUNING, grappleTarget, createPlayerState, spawnState, stepPlayer, surfaceHeight,
  type PlayerInput, type PlayerState,
} from "./index";

const MAP = LOBBY_MAP;
const inp = (o: Partial<PlayerInput> = {}): PlayerInput => ({ ...NO_INPUT, ...o });
const wallZ = COURSE.openingZ;
const roomX = (COURSE.roomMinX + COURSE.roomMaxX) / 2;
const ladderZ = COURSE.ladderBlockZ - COURSE.platformHalfZ;
const roofEdge = COURSE.ladderBlockZ + COURSE.platformHalfZ;
const grounded = (s: PlayerState) => s.y <= surfaceHeight(MAP, s.x, s.z, s.y) + 1e-6 && s.vy <= 0;

/** Run `ticks` ticks of `pick(state, tick)`. */
function run(s: PlayerState, ticks: number, pick: (s: PlayerState, n: number) => Partial<PlayerInput>): PlayerState {
  for (let n = 0; n < ticks; n++) s = stepPlayer(s, inp(pick(s, n)), TICK_DT, MAP);
  return s;
}

/** Walk toward (x, z) until within 0.15. */
function goTo(s: PlayerState, x: number, z: number, extra: Partial<PlayerInput> = {}, max = 400): PlayerState {
  for (let n = 0; n < max; n++) {
    const d = Math.hypot(x - s.x, z - s.z);
    if (d < 0.15) break;
    s = stepPlayer(s, inp({ moveX: (x - s.x) / d, moveZ: (z - s.z) / d, ...extra }), TICK_DT, MAP);
  }
  return s;
}

/** Approach the opening from the field side at (`wallX` + 4, wallZ), then head west, sliding or not. */
function throughOpening(slide: boolean): PlayerState {
  let s = goTo(spawnState({ x: COURSE.wallX + 4, z: wallZ }, MAP), COURSE.wallX + 4, wallZ);
  s = run(s, 4, () => ({ moveX: -1, sprint: true, slide }));
  return run(s, 60, (_, n) => ({ moveX: -1, sprint: true, slide: slide && n < 3 }));
}

/** Walk into the ladder and climb until on the roof. */
function climb(s: PlayerState): PlayerState {
  for (let n = 0; n < 200 && !(s.climb === 0 && s.y >= COURSE.ladderBlockHeight - 0.01); n++) s = stepPlayer(s, inp({ moveZ: 1 }), TICK_DT, MAP);
  return s;
}

/** Stand at the roof's north edge heading +z and cross the gap with a jump, sprinting or not. */
function jumpGap(sprint: boolean): PlayerState {
  let s = createPlayerState({ x: roomX, z: roofEdge - 2, y: COURSE.ladderBlockHeight });
  const v = TICK_DT * (sprint ? 9.6 : 6);
  s = run(s, 50, (st) => ({ moveZ: 1, sprint, jump: grounded(st) && st.z < roofEdge && st.z + v > roofEdge }));
  return s;
}

describe("obstacle course part 1", () => {
  it("is behind the -x end zone, clear of spawn, the field and the practice props", () => {
    const behindEndZone = -(STADIUM.fieldHalfLength + STADIUM.trackWidth);
    const pieces = MAP.cover!.filter((c) => c.kind === "block" && c.x < 0);
    expect(pieces.length).toBe(3);
    for (const c of pieces) if (c.kind === "block") expect(c.x + c.halfX).toBeLessThan(behindEndZone);
    expect(COURSE.wallX).toBeLessThan(-(STADIUM.fieldHalfLength + STADIUM.trackWidth + 3));
  });

  it("stage slide: blocked without a slide, through with one", () => {
    expect(throughOpening(false).x).toBeGreaterThan(COURSE.wallX);
    expect(throughOpening(true).x).toBeLessThan(COURSE.wallX - 1);
  });

  it("can't be jumped over the partition from the floor or the top bleacher row", () => {
    const top = STADIUM.rows * STADIUM.rowRise;
    const rowZ = STADIUM.halfWidth - STADIUM.wallThickness - 0.5;
    for (const [z, y] of [[0, 0], [rowZ, top], [-rowZ, top]] as const) {
      let s = createPlayerState({ x: COURSE.wallX + 3, z, y, doubleJump: 1, glide: 1 });
      s = run(s, 200, (st, n) => ({ moveX: -1, sprint: true, jump: n % 8 < 4 || !grounded(st) }));
      expect(s.x).toBeGreaterThan(COURSE.wallX);
    }
  });

  it("stage ladder: climbs the block to its roof", () => {
    let s = createPlayerState({ x: roomX, z: ladderZ - 2.5 });
    s = climb(s);
    expect(s.y).toBeCloseTo(COURSE.ladderBlockHeight, 1);
    expect(s.z).toBeGreaterThan(ladderZ);
  });

  it("stage gap: a sprinting jump clears it, a plain jump does not", () => {
    const sprinted = jumpGap(true);
    expect(sprinted.z).toBeGreaterThan(roofEdge + COURSE.gap);
    expect(sprinted.y).toBeCloseTo(COURSE.ladderBlockHeight, 1);
    const plain = jumpGap(false);
    expect(plain.y).toBeLessThan(1);
  });

  it("can't be jumped onto from the floor: the roofs are too high", () => {
    for (const z of [ladderZ - 1, roofEdge + COURSE.gap - 1]) {
      const s = run(createPlayerState({ x: roomX, z }), 90, () => ({ moveZ: 1, jump: true }));
      expect(s.y).toBeLessThan(1);
    }
  });

  it("goes from the floor to the end platform: slide in, ladder, sprint across, step up", () => {
    let s = spawnState({ x: COURSE.wallX + 4, z: wallZ }, MAP);
    s = run(s, 4, () => ({ moveX: -1, sprint: true, slide: true }));
    s = run(s, 60, (_, n) => ({ moveX: -1, sprint: true, slide: n < 3 }));
    expect(s.x).toBeLessThan(COURSE.wallX - 1);
    s = goTo(s, roomX, ladderZ - 2.5);
    s = climb(s);
    s = goTo(s, roomX, roofEdge - 1.5);
    s = run(s, 50, (st) => ({ moveZ: 1, sprint: true, jump: grounded(st) && st.z < roofEdge && st.z + 9.6 * TICK_DT > roofEdge }));
    expect(s.y).toBeCloseTo(COURSE.ladderBlockHeight, 1);
    const stepZ = roofEdge + COURSE.gap + 2 * COURSE.platformHalfZ;
    s = goTo(s, roomX, stepZ - 1);
    for (let n = 0; n < 60 && !(grounded(s) && s.y > COURSE.endHeight - 0.01); n++) s = stepPlayer(s, inp({ moveZ: 1, jump: grounded(s) }), TICK_DT, MAP);
    expect(s.y).toBeCloseTo(COURSE.endHeight, 1);
  });

  it("drops a fall to the floor, inside the stadium", () => {
    const s = run(createPlayerState({ x: roomX, z: roofEdge + 2, y: COURSE.ladderBlockHeight }), 120, () => ({}));
    expect(s.y).toBe(0);
    expect(Math.abs(s.x)).toBeLessThan(STADIUM.halfLength - STADIUM.wallThickness);
  });
});

describe("course partition", () => {
  it("can't be grappled", () => {
    const origin = { x: COURSE.wallX + 6, y: TUNING.aimOriginHeight, z: 0 };
    for (let pitch = -0.2; pitch <= 0.3; pitch += 0.1) {
      expect(grappleTarget(MAP, { origin, dir: { x: -Math.cos(pitch), y: Math.sin(pitch), z: 0 } })).toBeUndefined();
    }
  });
});
