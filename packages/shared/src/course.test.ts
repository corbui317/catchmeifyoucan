import { describe, expect, it } from "vitest";
import { LobbyPractice } from "./lobby-practice";
import {
  COURSE, LOBBY_MAP, NO_INPUT, STADIUM, TICK_DT, TUNING, grappleTarget, createPlayerState, powerUpFlags, spawnState, stepPlayer, surfaceHeight,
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
    expect(pieces.length).toBe(6);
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

// ---- Part 2: the power-up stages, from the end platform up to the top ----

const endZ = COURSE.ladderBlockZ + COURSE.platformHalfZ + COURSE.gap + 3 * COURSE.platformHalfZ;
const ledgeZ = endZ + 2 * COURSE.platformHalfZ;
const grappleZ = ledgeZ + 2 * COURSE.platformHalfZ;
const topEdge = COURSE.topZ + COURSE.platformHalfZ;
const onTop = (s: PlayerState) => s.y >= COURSE.topHeight - 0.01 && s.z < topEdge && s.z > COURSE.topZ - COURSE.platformHalfZ;

/** Jump, let go, and press again at the top of the jump: a double jump when the flag is set. Heads `moveZ`. */
function doubleJump(s: PlayerState, moveZ: number, ticks = 60): PlayerState {
  let airAt = -1;
  for (let n = 0; n < ticks; n++) {
    if (airAt < 0 && n > 3 && s.vy <= 0) airAt = n;
    s = stepPlayer(s, inp({ moveZ, jump: n < 3 || (airAt >= 0 && n < airAt + 3) }), TICK_DT, MAP);
  }
  return s;
}

/** The unit aim from a standing player at `from` to the point `to`. */
function aimAt(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }) {
  const o = { x: from.x, y: from.y + TUNING.aimOriginHeight, z: from.z };
  const len = Math.hypot(to.x - o.x, to.y - o.y, to.z - o.z);
  return { aimX: (to.x - o.x) / len, aimY: (to.y - o.y) / len, aimZ: (to.z - o.z) / len };
}

/** Fire the grapple at the grapple platform's top edge from `s`, held by a player in a fresh practice room. */
function fireGrappleAtPlatform(s: PlayerState): PlayerState {
  const practice = new LobbyPractice();
  practice.items.set("a", "grapple");
  const players = new Map([["a", s]]);
  practice.stepItems(new Map([["a", inp({ use: true, ...aimAt(s, { x: roomX, y: COURSE.grappleHeight - 0.3, z: grappleZ - COURSE.platformHalfZ }) })]]), players);
  for (let n = 0; n < 90 && s.grapple > 0; n++) s = stepPlayer(s, inp(), TICK_DT, MAP);
  return s;
}

/** From the grapple platform's far edge, sprint-jump toward the top and hold jump, gliding or not. */
function glideToTop(glide: boolean): PlayerState {
  let s = createPlayerState({ x: roomX, z: grappleZ + 1, y: COURSE.grappleHeight, glide: glide ? 1 : 0 });
  const edge = grappleZ - COURSE.platformHalfZ;
  s = goTo(s, roomX, edge + 1.2);
  for (let n = 0; n < 120 && !(n > 5 && grounded(s) && s.y > 1); n++) {
    s = stepPlayer(s, inp({ moveZ: -1, sprint: true, jump: s.z > edge - 1 ? grounded(s) : true }), TICK_DT, MAP);
  }
  return s;
}

describe("obstacle course part 2", () => {
  it("climbs in steps: the ledge needs a double jump, the grapple platform needs more than one", () => {
    const jump = TUNING.jumpVelocity ** 2 / (2 * TUNING.gravity);
    expect(COURSE.ledgeHeight - COURSE.endHeight).toBeGreaterThan(jump);
    expect(COURSE.ledgeHeight - COURSE.endHeight).toBeLessThan(2 * jump - 0.2);
    expect(COURSE.grappleHeight - COURSE.ledgeHeight).toBeGreaterThan(2 * jump + 0.5);
    expect(COURSE.topHeight).toBeGreaterThanOrEqual(8);
  });

  it("stage double jump: the ledge is reached with the power-up, not without", () => {
    const start = { x: roomX, z: endZ + 0.8, y: COURSE.endHeight };
    const with2 = doubleJump(createPlayerState({ ...start, doubleJump: 1 }), 1);
    expect(with2.y).toBeCloseTo(COURSE.ledgeHeight, 1);
    expect(with2.z).toBeGreaterThan(endZ + COURSE.platformHalfZ);
    const without = doubleJump(createPlayerState(start), 1);
    expect(without.y).toBeCloseTo(COURSE.endHeight, 1);
  });

  it("stage grapple: the platform is reached with the item, never by a double jump from the ledge", () => {
    const start = { x: roomX, z: ledgeZ + 1, y: COURSE.ledgeHeight };
    const pulled = fireGrappleAtPlatform(createPlayerState(start));
    expect(pulled.y).toBeCloseTo(COURSE.grappleHeight, 1);
    expect(pulled.z).toBeGreaterThan(grappleZ - COURSE.platformHalfZ);
    const jumped = doubleJump(createPlayerState({ ...start, doubleJump: 1, glide: 1 }), 1, 90);
    expect(jumped.y).toBeLessThan(COURSE.grappleHeight - 1);
  });

  it("stage glide: the top is reached gliding across the room, not without", () => {
    const glided = glideToTop(true);
    expect(onTop(glided)).toBe(true);
    const plain = glideToTop(false);
    expect(plain.y).toBeLessThan(COURSE.topHeight - 1);
  });

  it("can't be jumped onto from below: the ledge, the grapple platform and the top", () => {
    for (const [z, h] of [[ledgeZ - 2.2, COURSE.ledgeHeight], [grappleZ + 2.2, COURSE.grappleHeight], [COURSE.topZ + 3, COURSE.topHeight]] as const) {
      const s = doubleJump(createPlayerState({ x: roomX, z, y: 0, doubleJump: 1 }), z < 0 ? -1 : 1, 120);
      expect(s.y).toBeLessThan(h - 1);
    }
  });

  it("is finished from the floor: part 1, double jump pad, ledge, grapple pad, platform, glide pad, glide to the top", () => {
    const practice = new LobbyPractice();
    let s = spawnState({ x: COURSE.wallX + 4, z: wallZ }, MAP);
    /** One tick with the practice room: pads hand out power-ups and items, and a pressed use fires the item. */
    const tick = (input: Partial<PlayerInput>) => {
      const players = new Map([["a", s]]);
      practice.stepItems(new Map([["a", inp(input)]]), players);
      s = stepPlayer(s, inp(input), TICK_DT, MAP);
      const { taken, expired } = practice.step(new Map([["a", s]]));
      for (const t of taken) if (!(t.kind === "pistol" || t.kind === "grapple" || t.kind === "smoke")) Object.assign(s, powerUpFlags(t.kind));
      if (expired.length) Object.assign(s, powerUpFlags(undefined));
    };
    const runTicks = (n: number, pick: (n: number) => Partial<PlayerInput>) => { for (let i = 0; i < n; i++) tick(pick(i)); };
    const walkTo = (x: number, z: number, extra: Partial<PlayerInput> = {}) => {
      for (let n = 0; n < 400 && Math.hypot(x - s.x, z - s.z) > 0.15; n++) {
        const d = Math.hypot(x - s.x, z - s.z);
        tick({ moveX: (x - s.x) / d, moveZ: (z - s.z) / d, ...extra });
      }
    };
    // Part 1: slide in, ladder, sprint across, step up onto the end platform.
    runTicks(4, () => ({ moveX: -1, sprint: true, slide: true }));
    runTicks(60, (n) => ({ moveX: -1, sprint: true, slide: n < 3 }));
    walkTo(roomX, ladderZ - 2.5);
    for (let n = 0; n < 200 && !(s.climb === 0 && s.y >= COURSE.ladderBlockHeight - 0.01); n++) tick({ moveZ: 1 });
    walkTo(roomX, roofEdge - 1.5);
    runTicks(50, () => ({ moveZ: 1, sprint: true, jump: grounded(s) && s.z < roofEdge && s.z + 9.6 * TICK_DT > roofEdge }));
    walkTo(roomX, endZ - 2);
    for (let n = 0; n < 60 && !(grounded(s) && s.y > COURSE.endHeight - 0.01); n++) tick({ moveZ: 1, jump: grounded(s) });
    expect(s.y).toBeCloseTo(COURSE.endHeight, 1);
    // The double jump pad on the end platform, then up onto the ledge.
    walkTo(roomX, endZ);
    expect(s.doubleJump).toBe(1);
    let airAt = -1;
    for (let n = 0; n < 60; n++) {
      if (airAt < 0 && n > 3 && s.vy <= 0) airAt = n;
      tick({ moveZ: 1, jump: n < 3 || (airAt >= 0 && n < airAt + 3) });
    }
    expect(s.y).toBeCloseTo(COURSE.ledgeHeight, 1);
    // The grapple pad on the ledge, then pulled up onto the platform in front of it.
    walkTo(roomX, ledgeZ);
    expect(practice.items.get("a")).toBe("grapple");
    tick({ use: true, ...aimAt(s, { x: roomX, y: COURSE.grappleHeight - 0.3, z: grappleZ - COURSE.platformHalfZ }) });
    for (let n = 0; n < 90 && s.grapple > 0; n++) tick({});
    expect(s.y).toBeCloseTo(COURSE.grappleHeight, 1);
    // The glide pad there replaces the double jump, then glide across to the top.
    walkTo(roomX, grappleZ);
    expect(s.glide).toBe(1);
    expect(s.doubleJump).toBe(0);
    const edge = grappleZ - COURSE.platformHalfZ;
    walkTo(roomX, edge + 1.2);
    for (let n = 0; n < 120 && !(n > 5 && grounded(s) && s.y > 1); n++) tick({ moveZ: -1, sprint: true, jump: s.z > edge - 1 ? grounded(s) : true });
    expect(onTop(s)).toBe(true);
  });
});

describe("course partition above its top", () => {
  it("can't be latched onto above its drawn top either", () => {
    const origin = { x: COURSE.wallX + 6, y: COURSE.wallHeight + 3, z: 0 };
    for (let pitch = 0; pitch <= 0.4; pitch += 0.1) {
      expect(grappleTarget(MAP, { origin, dir: { x: -Math.cos(pitch), y: Math.sin(pitch), z: 0 } })).toBeUndefined();
    }
  });
});
