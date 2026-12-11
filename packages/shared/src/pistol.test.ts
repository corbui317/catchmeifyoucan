import { describe, expect, it } from "vitest";
import {
  MAP_1, type MapDef, NO_INPUT, PLAYER_RADIUS, Round, TICK_RATE, TUNING, createPlayerState, groundHeight, padSites, rayHitsPlayer, sanitizeInput,
  shotBlockedAt, shotRay, stepPlayer, DIVE_LUNGE, DIVE_NONE, type PlayerInput, type PowerUpType, type RoundEvent, type RoundOptions,
} from "./index";

const NONE = new Map<string, PlayerInput>();
const press = (id: string, o: Partial<PlayerInput> = {}) => new Map([[id, { ...NO_INPUT, seq: 1, use: true, ...o }]]);
const release = (id: string) => new Map([[id, { ...NO_INPUT, seq: 1, use: false }]]);
const run = (r: Round, ticks: number) => {
  for (let n = 0; n < ticks; n++) r.step(NONE);
};
/** Tick with everyone sending idle input, as live players do (a player's own clock, stun included, runs on their inputs). */
const idle = (r: Round, ticks: number) => {
  const inputs = new Map([...r.states.keys()].map((id) => [id, { ...NO_INPUT, seq: 1 }]));
  for (let n = 0; n < ticks; n++) r.step(inputs);
};
const shots = (events: RoundEvent[]) => events.filter((e): e is Extract<RoundEvent, { type: "shot" }> => e.type === "shot");

const C = MAP_1.chaserSpawn;
/** Stand a player on the ground at an offset from the middle of the bowl. */
function put(r: Round, id: string, dx: number, dz: number) {
  const x = C.x + dx;
  const z = C.z + dz;
  Object.assign(r.states.get(id)!, { x, y: groundHeight(MAP_1, x, z), z, vy: 0 });
}

/** A running round: chaser "c" far off to the side, runners "r1" (shooter, facing +x) and "r2" (target, 8 units ahead). */
function shootout(opts: Partial<RoundOptions> = {}) {
  const r = new Round({ chaserId: "c", runnerIds: ["r1", "r2"], seconds: 300, headStartSeconds: 0.0001, rng: () => 0.5, odds: { pistol: 1 }, ...opts });
  run(r, 1);
  expect(r.phase).toBe("running");
  put(r, "c", 0, 12);
  put(r, "r1", -4, 0);
  put(r, "r2", 4, 0);
  Object.assign(r.states.get("r1")!, { faceX: 1, faceZ: 0 });
  r.items.set("r1", "pistol");
  return r;
}
/** Aim from a shooter's camera pivot at the middle of a body standing at (dx, dz) from the bowl's middle. */
function aimAtPoint(r: Round, shooter: string, dx: number, dz: number) {
  const s = r.states.get(shooter)!;
  const x = C.x + dx;
  const z = C.z + dz;
  const v = { x: x - s.x, y: groundHeight(MAP_1, x, z) + TUNING.pistolHitHeight / 2 - (s.y + TUNING.aimOriginHeight), z: z - s.z };
  const len = Math.hypot(v.x, v.y, v.z);
  return { aimX: v.x / len, aimY: v.y / len, aimZ: v.z / len };
}
/** Aim from r1 at r2 in the default layout (r1 at x -4, r2 at x +4). */
const ahead = { aimX: 8 / Math.hypot(8, 1.05), aimY: -1.05 / Math.hypot(8, 1.05), aimZ: 0 };
/** Fire with the given aim. */
const fire = (r: Round, id = "r1", input: Partial<PlayerInput> = ahead, lag?: ReadonlyMap<string, number>) => r.step(press(id, input), 0, lag);

/** Map 1 with one wall across the middle of the bowl (ground is level there), running along z. */
const WALLED: MapDef = { ...MAP_1, walls: [{ x: C.x, z: C.z, angle: Math.PI / 2, halfLength: 6, halfThickness: 0.5, height: 2 }] };
const across = { x: -1, z: 0 };

describe("shot geometry", () => {
  const feet = { x: 10, y: 0, z: 0 };
  const level = { origin: { x: 0, y: 1, z: 0 }, dir: { x: 1, y: 0, z: 0 } };

  it("hits a body in line and reports the distance to its near edge", () => {
    expect(rayHitsPlayer(level, feet)).toBeCloseTo(10 - PLAYER_RADIUS);
  });
  it("misses to the side, over the head, behind the shooter and beyond range", () => {
    expect(rayHitsPlayer(level, { ...feet, z: PLAYER_RADIUS + 0.1 })).toBeUndefined();
    expect(rayHitsPlayer({ ...level, origin: { ...level.origin, y: TUNING.pistolHitHeight + 0.1 } }, feet)).toBeUndefined();
    expect(rayHitsPlayer({ ...level, dir: { x: -1, y: 0, z: 0 } }, feet)).toBeUndefined();
    expect(rayHitsPlayer(level, { ...feet, x: TUNING.pistolRange + 5 })).toBeUndefined();
  });
  it("hits a body about 40 units away and not 41", () => {
    expect(rayHitsPlayer(level, { ...feet, x: TUNING.pistolRange + PLAYER_RADIUS - 0.01 })).toBeDefined();
    expect(rayHitsPlayer(level, { ...feet, x: TUNING.pistolRange + PLAYER_RADIUS + 0.5 })).toBeUndefined();
  });
  it("aims along the input, or level along the facing when there is no aim", () => {
    const at = { x: 3, y: 0, z: 4 };
    expect(shotRay(at, { faceX: 0, faceZ: -1 }, { aimX: 0, aimY: 0, aimZ: 0 }).dir).toEqual({ x: 0, y: 0, z: -1 });
    expect(shotRay(at, { faceX: 0, faceZ: -1 }, { aimX: 0, aimY: 1, aimZ: 0 }).dir).toEqual({ x: 0, y: 1, z: 0 });
    expect(shotRay(at, { faceX: 0, faceZ: -1 }, ahead).origin).toEqual({ x: 3, y: TUNING.aimOriginHeight, z: 4 });
  });
  it("hits someone on the same ground when fired with no aim", () => {
    const at = { x: 0, y: 0, z: 0 };
    const ray = shotRay(at, { faceX: 1, faceZ: 0 }, { aimX: 0, aimY: 0, aimZ: 0 });
    expect(rayHitsPlayer(ray, feet)).toBeCloseTo(10 - PLAYER_RADIUS);
  });
  it("is stopped by a wall but not by open ground", () => {
    const y = groundHeight(MAP_1, C.x, C.z) + 1;
    const through = { origin: { x: C.x - across.x * 5, y, z: C.z }, dir: { x: across.x, y: 0, z: 0 } };
    expect(shotBlockedAt(WALLED, through, 20)).toBeGreaterThan(4);
    expect(shotBlockedAt(WALLED, through, 20)).toBeLessThan(6);
    expect(shotBlockedAt(MAP_1, { origin: { x: C.x - 6, y: groundHeight(MAP_1, C.x, C.z) + 2, z: C.z }, dir: { x: 1, y: 0, z: 0 } }, 12)).toBe(Infinity);
  });
  it("normalizes untrusted aim and drops a bad one", () => {
    const s = sanitizeInput({ aimX: 3, aimY: 0, aimZ: 4, use: true });
    expect([s.aimX, s.aimY, s.aimZ]).toEqual([0.6, 0, 0.8]);
    expect(s.use).toBe(true);
    const bad = sanitizeInput({ aimX: NaN, aimY: 1, aimZ: 0, use: "yes" as unknown as boolean });
    expect([bad.aimX, bad.aimY, bad.aimZ, bad.use]).toEqual([0, 0, 0, false]);
  });
});

describe("knockdown", () => {
  it("ignores input and ends a dive while stunned, then recovers", () => {
    const diving = createPlayerState({ y: 0, dive: DIVE_LUNGE, diveTimer: 0.3, stun: 1 });
    const hit = stepPlayer(diving, { moveX: 1, sprint: true, jump: true }, 1 / TICK_RATE);
    expect(hit.dive).toBe(DIVE_NONE);
    expect(hit.x).toBe(0);
    expect(hit.vy).toBe(0);
    let s = createPlayerState({ stun: 2 / TICK_RATE });
    s = stepPlayer(s, { moveX: 1 }, 1 / TICK_RATE);
    s = stepPlayer(s, { moveX: 1 }, 1 / TICK_RATE);
    expect(s.stun).toBe(0);
    expect(s.x).toBe(0);
    expect(stepPlayer(s, { moveX: 1 }, 1 / TICK_RATE).x).toBeGreaterThan(0);
  });
});

describe("the item slot", () => {
  const pad = padSites(MAP_1)[0]!;
  const onPad = (r: Round, id: string) => Object.assign(r.states.get(id)!, { x: pad.x, y: pad.y, z: pad.z, vy: 0 });

  it("takes a pistol from a pad into the slot, not as a power-up", () => {
    const r = new Round({ chaserId: "c", runnerIds: ["r1"], seconds: 300, rng: () => 0.5, odds: { pistol: 1 } });
    onPad(r, "r1");
    expect(r.step(NONE)).toContainEqual({ type: "pickup", playerId: "r1", padIndex: 0, kind: "pistol" });
    expect(r.items.get("r1")).toBe("pistol");
    expect(r.powerUps.has("r1")).toBe(false);
    expect(r.pickups.pads[0]!.full).toBe(false);
  });

  it("leaves the pad alone when the slot is full, so someone else can take it", () => {
    const r = new Round({ chaserId: "c", runnerIds: ["r1", "r2"], seconds: 300, rng: () => 0.5, odds: { pistol: 1 } });
    r.items.set("r1", "pistol");
    onPad(r, "r1");
    expect(r.step(NONE).filter((e) => e.type === "pickup")).toEqual([]);
    expect(r.pickups.pads[0]!.full).toBe(true);
    onPad(r, "r2");
    expect(r.step(NONE).filter((e) => e.type === "pickup")).toHaveLength(1);
    expect(r.items.get("r2")).toBe("pistol");
  });

  it("still takes a power-up with a full item slot", () => {
    const r = new Round({ chaserId: "c", runnerIds: ["r1"], seconds: 300, rng: () => 0.5, odds: { doubleJump: 1 } });
    r.items.set("r1", "pistol");
    onPad(r, "r1");
    r.step(NONE);
    expect(r.powerUps.get("r1")!.type satisfies PowerUpType).toBe("doubleJump");
    expect(r.items.get("r1")).toBe("pistol");
  });

  it("takes a caught runner's item away", () => {
    const r = shootout();
    const c = r.states.get("c")!;
    Object.assign(r.states.get("r1")!, { x: c.x + 1, y: c.y, z: c.z });
    r.step(NONE);
    expect(r.caught.has("r1")).toBe(true);
    expect(r.items.has("r1")).toBe(false);
  });

  it("is emptied for everyone when the round ends", () => {
    const r = shootout();
    r.items.set("r2", "pistol");
    r.removePlayer("c");
    expect(r.phase).toBe("ended");
    expect(r.items.size).toBe(0);
  });

  it("empties when a player leaves", () => {
    const r = shootout();
    r.removePlayer("r1");
    expect(r.items.size).toBe(0);
  });
});

describe("firing the pistol", () => {
  it("stuns the target for 2 s and spends the pistol", () => {
    const r = shootout();
    const events = fire(r);
    expect(shots(events)).toEqual([expect.objectContaining({ shooterId: "r1", hitId: "r2" })]);
    expect(r.states.get("r2")!.stun).toBe(TUNING.pistolStunSeconds);
    expect(r.items.has("r1")).toBe(false);
  });

  it("works from the chaser too, on a runner", () => {
    const r = shootout();
    r.items.set("c", "pistol");
    put(r, "c", 0, 0);
    put(r, "r2", 0, 10);
    fire(r, "c", aimAtPoint(r, "c", 0, 10));
    expect(r.states.get("r2")!.stun).toBe(TUNING.pistolStunSeconds);
  });

  it("is never a catch, even at point-blank range", () => {
    const r = shootout({ rng: () => 0.5 });
    r.items.set("c", "pistol");
    put(r, "c", 0, 0);
    put(r, "r2", 0, 3);
    const events = fire(r, "c", aimAtPoint(r, "c", 0, 3));
    expect(events.filter((e) => e.type === "caught")).toEqual([]);
    expect(r.caught.size).toBe(0);
    expect(r.states.get("r2")!.stun).toBe(TUNING.pistolStunSeconds);
  });

  it("a stunned chaser cannot catch, and can once the stun is over", () => {
    const r = shootout();
    r.items.set("r1", "pistol");
    // r1 shoots the chaser, r2 stands right next to the chaser.
    put(r, "r1", 0, 6);
    put(r, "r2", 1, 12);
    fire(r, "r1", aimAtPoint(r, "r1", 0, 12));
    expect(r.states.get("c")!.stun).toBeGreaterThan(0);
    idle(r, TUNING.pistolStunSeconds * TICK_RATE - 3);
    expect(r.caught.size).toBe(0);
    idle(r, 4);
    expect(r.caught.has("r2")).toBe(true);
  });

  it("lets a stunned runner be caught", () => {
    const r = shootout();
    put(r, "c", 0, 0);
    put(r, "r1", -6, 0);
    put(r, "r2", 0, 10);
    r.items.set("c", "pistol");
    fire(r, "c", aimAtPoint(r, "c", 0, 10));
    expect(r.states.get("r2")!.stun).toBeGreaterThan(0);
    Object.assign(r.states.get("c")!, { x: C.x, z: C.z + 9 });
    r.step(NONE);
    expect(r.caught.has("r2")).toBe(true);
  });

  it("wastes the shot on a runner with the invulnerability power-up", () => {
    const r = shootout();
    r.powerUps.set("r2", { type: "invulnerable", left: TUNING.invulnerableSeconds });
    r.states.get("r2")!.invulnerable = 1;
    const events = fire(r);
    expect(shots(events)).toEqual([expect.objectContaining({ shooterId: "r1", wasted: true })]);
    expect(r.states.get("r2")!.stun).toBe(0);
    expect(r.items.has("r1")).toBe(false);
  });

  it("wastes the shot on an invulnerable chaser, who is not stunned", () => {
    const r = shootout();
    put(r, "c", 4, 0);
    put(r, "r2", 0, 12);
    r.states.get("c")!.invulnerable = 1;
    const events = fire(r);
    expect(shots(events)).toEqual([expect.objectContaining({ shooterId: "r1", wasted: true })]);
    expect(r.states.get("c")!.stun).toBe(0);
  });

  it("misses, still spending the pistol, when nobody is in the line", () => {
    const r = shootout();
    const events = fire(r, "r1", { aimX: -1, aimY: 0, aimZ: 0 });
    expect(shots(events)).toEqual([expect.objectContaining({ shooterId: "r1" })]);
    expect(shots(events)[0]!.hitId).toBeUndefined();
    expect(r.items.has("r1")).toBe(false);
  });

  it("hits the nearest of two in line", () => {
    const r = shootout({ runnerIds: ["r1", "r2", "r3"] });
    r.items.set("r1", "pistol");
    put(r, "r3", 9, 0);
    fire(r, "r1", aimAtPoint(r, "r1", 4, 0));
    expect(r.states.get("r2")!.stun).toBeGreaterThan(0);
    expect(r.states.get("r3")!.stun).toBe(0);
  });

  it("cannot be fired by a caught runner, a stunned player or the frozen chaser", () => {
    const r = shootout();
    r.states.get("r1")!.stun = 1;
    expect(shots(fire(r))).toEqual([]);
    expect(r.items.get("r1")).toBe("pistol");
    r.states.get("r1")!.stun = 0;
    r.caught.add("r1");
    expect(shots(fire(r))).toEqual([]);
    const h = new Round({ chaserId: "c", runnerIds: ["r1"], seconds: 30 });
    h.items.set("c", "pistol");
    expect(shots(h.step(press("c", ahead)))).toEqual([]);
    expect(h.items.get("c")).toBe("pistol");
  });

  it("needs a fresh press: a button held down while picking it up does not fire", () => {
    const r = shootout();
    r.items.delete("r1");
    r.step(press("r1", ahead));
    r.items.set("r1", "pistol");
    expect(shots(r.step(press("r1", ahead)))).toEqual([]);
    expect(r.items.get("r1")).toBe("pistol");
    r.step(release("r1"));
    expect(shots(r.step(press("r1", ahead)))).toHaveLength(1);
  });

  it("does not shoot through a wall", () => {
    const r = shootout({ map: WALLED });
    put(r, "r1", 3, 0);
    put(r, "r2", -3, 0);
    r.items.set("r1", "pistol");
    const events = fire(r, "r1", aimAtPoint(r, "r1", -3, 0));
    expect(shots(events)[0]!.hitId).toBeUndefined();
    expect(r.states.get("r2")!.stun).toBe(0);
    expect(r.items.has("r1")).toBe(false);
  });

  it("judges the shot against where the shooter saw the target, not only where it is now", () => {
    const r = shootout();
    run(r, 6); // r2 stands in line for a while
    put(r, "r2", 4, 5); // then it steps out of the line
    const missed = fire(r, "r1", ahead);
    expect(shots(missed)[0]!.hitId).toBeUndefined();

    const r2 = shootout();
    run(r2, 6);
    put(r2, "r2", 4, 5);
    const lagged = fire(r2, "r1", ahead, new Map([["r1", 100]]));
    expect(shots(lagged)[0]!.hitId).toBe("r2");
    expect(r2.states.get("r2")!.stun).toBe(TUNING.pistolStunSeconds);
  });
});
