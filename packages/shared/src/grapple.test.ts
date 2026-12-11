import { describe, expect, it } from "vitest";
import {
  MAP_1, type MapDef, NO_INPUT, PLAYER_RADIUS, Round, TICK_RATE, TUNING, createPlayerState, grappleTarget, groundHeight, shotRay, stepPlayer,
  type PlayerInput, type RoundEvent, type ShotRay,
} from "./index";

const C = MAP_1.chaserSpawn;
const gy = groundHeight(MAP_1, C.x, C.z);
/** A wide wall across the middle of the bowl (ground is level there), 4 high with a walkable top, and one without. */
const ROOFED: MapDef = { ...MAP_1, walls: [{ x: C.x, z: C.z, angle: Math.PI / 2, halfLength: 8, halfThickness: 3, height: 4, walkableTop: true }], ladders: [{ x: C.x + 20, z: C.z + 20, angle: 0, width: 1.4, baseY: gy, topY: gy + 4 }] };
const PLAIN: MapDef = { ...MAP_1, walls: [{ ...ROOFED.walls[0]!, walkableTop: false }] };
/** Aim from a player standing 8 units short of the wall (on -x) at a point on its near face at `height` above the ground. */
const FOOT = { x: C.x - 11, y: groundHeight(MAP_1, C.x - 11, C.z), z: C.z };
function aimAt(height: number): ShotRay {
  const o = { x: FOOT.x, y: FOOT.y + TUNING.aimOriginHeight, z: FOOT.z };
  const t = { x: C.x - 3, y: gy + height, z: C.z };
  const len = Math.hypot(t.x - o.x, t.y - o.y, t.z - o.z);
  return { origin: o, dir: { x: (t.x - o.x) / len, y: (t.y - o.y) / len, z: (t.z - o.z) / len } };
}

describe("where a grapple latches", () => {
  it("lands on the roof when aimed near the top", () => {
    const g = grappleTarget(ROOFED, aimAt(3.5))!;
    expect(g.roof).toBe(true);
    expect(g.land.y).toBeCloseTo(gy + 4);
    expect(g.land.x).toBeGreaterThan(C.x - 3 + PLAYER_RADIUS * 0.9 - 1e-6);
    expect(g.land.x).toBeLessThan(C.x + 3);
  });
  it("hangs beside the wall when aimed low or at a wall with no roof", () => {
    const low = grappleTarget(ROOFED, aimAt(1))!;
    expect(low.roof).toBe(false);
    expect(low.land.x).toBeLessThan(C.x - 3);
    const plain = grappleTarget(PLAIN, aimAt(3.5))!;
    expect(plain.roof).toBe(false);
  });
  it("misses open ground, empty sky and anything past the range", () => {
    expect(grappleTarget(ROOFED, { origin: { x: FOOT.x, y: gy + 2, z: FOOT.z }, dir: { x: 0, y: -1, z: 0 } })).toBeUndefined();
    expect(grappleTarget(ROOFED, { origin: { x: FOOT.x, y: gy + 2, z: FOOT.z }, dir: { x: 0, y: 1, z: 0 } })).toBeUndefined();
    expect(grappleTarget(ROOFED, aimAt(3.5), 5)).toBeUndefined();
    const far = { ...aimAt(3.5), origin: { x: C.x - 40, y: gy + TUNING.aimOriginHeight, z: C.z } };
    expect(grappleTarget(ROOFED, far)).toBeUndefined();
  });
  it("reaches a surface about 25 units away and not 27", () => {
    // A big flat map, so only the range decides.
    const FLAT: MapDef = {
      id: "flat", name: "flat", defaultRoundSeconds: 60, rings: [{ innerRadius: 0, outerRadius: 1000, y: 0 }], ramps: [], outerRadius: 1000,
      runnerSpawnRadius: 10, chaserSpawn: { x: 0, z: 0 }, cover: [], walls: [{ x: 100, z: 0, angle: Math.PI / 2, halfLength: 8, halfThickness: 1, height: 4 }],
    };
    const at = (d: number) => ({ origin: { x: 99 - d, y: 3, z: 0 }, dir: { x: 1, y: 0, z: 0 } });
    expect(TUNING.grappleRange).toBe(25);
    expect(grappleTarget(FLAT, at(TUNING.grappleRange - 1))).toBeDefined();
    expect(grappleTarget(FLAT, at(TUNING.grappleRange + 2))).toBeUndefined();
  });
});

describe("the pull", () => {
  const pulled = createPlayerState({ x: 0, y: 0, z: 0, grapple: 2, grappleX: 12, grappleY: 4, grappleZ: 0 });
  it("goes straight to the target at grapple speed, ignoring input", () => {
    const s = stepPlayer(pulled, { moveZ: 1, jump: true, dive: true }, 1 / TICK_RATE);
    const step = TUNING.grappleSpeed / TICK_RATE;
    const len = Math.hypot(12, 4);
    expect(s.x).toBeCloseTo((12 / len) * step);
    expect(s.y).toBeCloseTo((4 / len) * step);
    expect(s.z).toBe(0);
    expect(s.vy).toBe(0);
  });
  it("arrives exactly on the target and then ends", () => {
    let s = pulled;
    let ticks = 0;
    while (s.grapple > 0 && ticks < 200) {
      s = stepPlayer(s, {}, 1 / TICK_RATE);
      ticks++;
    }
    expect([s.x, s.y, s.z]).toEqual([12, 4, 0]);
    expect(ticks).toBeCloseTo(Math.ceil(Math.hypot(12, 4) / TUNING.grappleSpeed * TICK_RATE), 0);
  });
  it("is cancelled by a knockdown", () => {
    expect(stepPlayer({ ...pulled, stun: 1 }, {}, 1 / TICK_RATE).grapple).toBe(0);
  });
});

describe("using the grapple in a round", () => {
  const NONE = new Map<string, PlayerInput>();
  const grapples = (events: RoundEvent[]) => events.filter((e): e is Extract<RoundEvent, { type: "grapple" }> => e.type === "grapple");
  function setup(map: MapDef) {
    const r = new Round({ chaserId: "c", runnerIds: ["r1"], seconds: 300, headStartSeconds: 0.0001, map, odds: { grapple: 1 } });
    r.step(NONE);
    expect(r.phase).toBe("running");
    Object.assign(r.states.get("c")!, { x: C.x + 15, y: gy, z: C.z + 15 });
    Object.assign(r.states.get("r1")!, { ...FOOT, vy: 0 });
    r.items.set("r1", "grapple");
    return r;
  }
  const ray = aimAt(3.5);
  const aim = { aimX: ray.dir.x, aimY: ray.dir.y, aimZ: ray.dir.z };
  const press = (extra: Partial<PlayerInput> = aim) => new Map([["r1", { ...NO_INPUT, seq: 1, use: true, ...extra }]]);
  const idle = new Map([["r1", { ...NO_INPUT, seq: 1 }], ["c", { ...NO_INPUT, seq: 1 }]]);

  it("pulls the player onto the roof and spends the grapple", () => {
    const r = setup(ROOFED);
    const events = r.step(press());
    expect(grapples(events)).toEqual([expect.objectContaining({ playerId: "r1", hit: true })]);
    expect(r.items.has("r1")).toBe(false);
    expect(r.states.get("r1")!.grapple).toBeGreaterThan(0);
    let ticks = 0;
    while (r.states.get("r1")!.grapple > 0 && ticks++ < 200) r.step(idle);
    const s = r.states.get("r1")!;
    expect(s.y).toBeCloseTo(gy + 4);
    expect(s.x).toBeGreaterThan(C.x - 3);
    // Stays up there once the pull is over.
    for (let n = 0; n < TICK_RATE; n++) r.step(idle);
    expect(r.states.get("r1")!.y).toBeCloseTo(gy + 4);
  });

  it("keeps the grapple on a miss", () => {
    const r = setup(ROOFED);
    const events = r.step(press({ aimX: 0, aimY: 1, aimZ: 0 }));
    expect(grapples(events)).toEqual([expect.objectContaining({ hit: false })]);
    expect(r.items.get("r1")).toBe("grapple");
    expect(r.states.get("r1")!.grapple).toBe(0);
  });

  it("can't be used while stunned, caught or climbing", () => {
    const stunned = setup(ROOFED);
    stunned.states.get("r1")!.stun = 1;
    expect(grapples(stunned.step(press()))).toEqual([]);
    expect(stunned.items.get("r1")).toBe("grapple");

    const climbing = setup(ROOFED);
    climbing.states.get("r1")!.climb = 1;
    expect(grapples(climbing.step(press()))).toEqual([]);
    expect(climbing.items.get("r1")).toBe("grapple");

    const caught = setup(ROOFED);
    const c = caught.states.get("c")!;
    Object.assign(caught.states.get("r1")!, { x: c.x + 1, z: c.z });
    caught.step(NONE);
    expect(caught.caught.has("r1")).toBe(true);
    expect(caught.items.has("r1")).toBe(false);
  });

  it("needs a fresh press, and ends any dive or slide when it fires", () => {
    const r = setup(ROOFED);
    Object.assign(r.states.get("r1")!, { slide: 1, slideTimer: 0.5 });
    r.step(press());
    const s = r.states.get("r1")!;
    expect(s.slide).toBe(0);
    expect(shotRay(s, s, aim).dir).toBeDefined();
  });
});
