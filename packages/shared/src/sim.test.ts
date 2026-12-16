import { describe, expect, it } from "vitest";
import {
  DIVE_GROUND, DIVE_LUNGE, DIVE_NONE, NO_INPUT, SnapshotBuffer, TICK_DT, TICK_RATE, TUNING, Predictor,
  createPlayerState, sanitizeInput, stepPlayer, type PlayerInput, type PlayerState,
  MAP_1, MAP_2, MAX_STEP_UP, PLAYER_RADIUS, PLAYER_SCALE, distanceToCover, groundHeight, runnerSpawns, spawnState, type MapDef,
} from "./index";

const inp = (o: Partial<PlayerInput> = {}): PlayerInput => ({ ...NO_INPUT, ...o });
const secs = (n: number) => Math.round(n * TICK_RATE);

/** A big featureless disc, so tests of speed and stamina don't hit Map 1's rings and walls. */
const OPEN: MapDef = {
  id: "open", defaultRoundSeconds: 180, name: "open", rings: [{ innerRadius: 0, outerRadius: 1000, y: 0 }], ramps: [], walls: [],
  outerRadius: 1000, runnerSpawnRadius: 10, chaserSpawn: { x: 0, z: 0 },
};

function run(state: PlayerState, ticks: number, input: Partial<PlayerInput>, map: MapDef = OPEN) {
  let s = state;
  for (let n = 0; n < ticks; n++) s = stepPlayer(s, inp(input), TICK_DT, map);
  return s;
}

describe("running", () => {
  it("one second of input travels moveSpeed units", () => {
    const s = run(createPlayerState(), TICK_RATE, { moveX: 1 });
    expect(s.x).toBeCloseTo(TUNING.moveSpeed, 5);
  });
  it("is not faster diagonally and stays in the arena", () => {
    const s = run(createPlayerState(), TICK_RATE, { moveX: 1, moveZ: -1 });
    expect(Math.hypot(s.x, s.z)).toBeCloseTo(TUNING.moveSpeed, 5);
    const far = run(createPlayerState(), TICK_RATE * 600, { moveX: 1, moveZ: 1 });
    expect(Math.hypot(far.x, far.z)).toBeLessThanOrEqual(OPEN.outerRadius - PLAYER_RADIUS + 1e-6);
  });
  it("applies the per-player speed multiplier", () => {
    const s = run(createPlayerState({ speedMul: TUNING.chaserSpeedMultiplier }), TICK_RATE, { moveX: 1 });
    expect(s.x).toBeCloseTo(TUNING.moveSpeed * 1.1, 5);
  });
});

describe("sprint and stamina", () => {
  it("sprints faster and drains stamina", () => {
    const s = run(createPlayerState(), TICK_RATE, { moveX: 1, sprint: true });
    expect(s.x).toBeCloseTo(TUNING.moveSpeed * TUNING.sprintMultiplier, 5);
    expect(s.stamina).toBeCloseTo(1 - TUNING.staminaDrainPerSec, 5);
  });
  it("runs out after a full bar and falls back to normal speed", () => {
    const empty = run(createPlayerState(), secs(1 / TUNING.staminaDrainPerSec) + 2, { moveX: 1, sprint: true });
    expect(empty.stamina).toBe(0);
    const before = empty.x;
    expect(run(empty, 1, { moveX: 1, sprint: true }).x - before).toBeCloseTo(TUNING.moveSpeed * TICK_DT, 5);
  });
  it("does not refill until the delay has passed, then refills", () => {
    const drained = run(createPlayerState(), TICK_RATE, { moveX: 1, sprint: true });
    const justBefore = run(drained, secs(TUNING.staminaRefillDelay) - 1, {});
    expect(justBefore.stamina).toBeCloseTo(drained.stamina, 9);
    const after = run(drained, secs(TUNING.staminaRefillDelay) + secs(0.5), {});
    expect(after.stamina).toBeCloseTo(drained.stamina + TUNING.staminaRefillPerSec * 0.5, 1);
    expect(run(drained, TICK_RATE * 20, {}).stamina).toBe(TUNING.staminaMax);
  });
  it("lasts 9 s from full, waits 1 s, then refills empty to full in 6 s", () => {
    expect(1 / TUNING.staminaDrainPerSec).toBeCloseTo(9, 9);
    expect(TUNING.staminaRefillDelay).toBe(1);
    expect(TUNING.staminaMax / TUNING.staminaRefillPerSec).toBeCloseTo(6, 9);
    expect(run(createPlayerState(), secs(8.9), { moveX: 1, sprint: true }).stamina).toBeGreaterThan(0);
    const empty = run(createPlayerState(), secs(9) + 2, { moveX: 1, sprint: true });
    expect(empty.stamina).toBe(0);
    expect(run(empty, secs(1 + 3), {}).stamina).toBeCloseTo(0.5, 1);
    expect(run(empty, secs(1 + 5.5), {}).stamina).toBeLessThan(1);
    expect(run(empty, secs(1 + 6) + 2, {}).stamina).toBe(1);
  });
  it("sprints on partial stamina", () => {
    const partial = run(createPlayerState(), secs(8), { moveX: 1, sprint: true });
    expect(partial.stamina).toBeGreaterThan(0);
    const x0 = partial.x;
    expect(run(partial, 1, { moveX: 1, sprint: true }).x - x0).toBeCloseTo(TUNING.moveSpeed * TUNING.sprintMultiplier * TICK_DT, 5);
  });
  it("resets the refill delay when sprinting again", () => {
    let s = run(createPlayerState(), TICK_RATE, { moveX: 1, sprint: true });
    s = run(s, secs(0.8), {});
    s = run(s, 1, { moveX: 1, sprint: true });
    const stamina = s.stamina;
    expect(run(s, secs(0.5), {}).stamina).toBeCloseTo(stamina, 9);
  });
  it("standing still with sprint held does not drain", () => {
    expect(run(createPlayerState(), TICK_RATE, { sprint: true }).stamina).toBe(1);
  });
});

describe("jump", () => {
  it("follows a parabolic arc and lands", () => {
    let s = stepPlayer(createPlayerState(), inp({ jump: true }));
    let peak = 0;
    let ticks = 1;
    while (s.y > 0) {
      peak = Math.max(peak, s.y);
      s = stepPlayer(s, NO_INPUT);
      ticks++;
    }
    const apex = TUNING.jumpVelocity ** 2 / (2 * TUNING.gravity);
    expect(peak).toBeGreaterThan(apex * 0.85);
    expect(peak).toBeLessThanOrEqual(apex * 1.05);
    expect(ticks * TICK_DT).toBeCloseTo((2 * TUNING.jumpVelocity) / TUNING.gravity, 0);
    expect(s).toMatchObject({ y: 0, vy: 0 });
  });
  it("cannot jump in the air", () => {
    let s = run(createPlayerState(), 3, { jump: true });
    const vy = s.vy;
    s = stepPlayer(s, inp({ jump: true }));
    expect(s.vy).toBeLessThan(vy);
  });
});

describe("double jump", () => {
  const withPower = () => createPlayerState({ doubleJump: 1 });
  /** Jump, then let go and wait in the air until falling. */
  const airborne = (s: PlayerState) => {
    s = stepPlayer(s, inp({ jump: true }));
    s = run(s, 4, {});
    return s;
  };
  it("gives a second full jump from a fresh press in the air", () => {
    let s = airborne(withPower());
    expect(s.y).toBeGreaterThan(0);
    s = stepPlayer(s, inp({ jump: true }));
    expect(s.vy).toBeGreaterThan(TUNING.jumpVelocity - TUNING.gravity * TICK_DT * 1.5);
    let peak = s.y;
    while (s.y > 0) {
      peak = Math.max(peak, s.y);
      s = stepPlayer(s, NO_INPUT);
    }
    expect(peak).toBeGreaterThan(TUNING.jumpVelocity ** 2 / (2 * TUNING.gravity) * 1.5);
  });
  it("allows only one extra jump per airtime and needs a new press", () => {
    let s = airborne(withPower());
    s = stepPlayer(s, inp({ jump: true }));
    s = run(s, 3, {});
    const vy = s.vy;
    s = stepPlayer(s, inp({ jump: true }));
    expect(s.vy).toBeLessThan(vy);
    // Holding jump through the first jump does not trigger the second.
    let held = stepPlayer(withPower(), inp({ jump: true }));
    held = run(held, 6, { jump: true });
    expect(held.vy).toBeLessThan(TUNING.jumpVelocity - 5);
  });
  it("is not possible without the power-up, and resets on landing", () => {
    let s = airborne(createPlayerState());
    const vy = s.vy;
    s = stepPlayer(s, inp({ jump: true }));
    expect(s.vy).toBeLessThan(vy);
    s = airborne(withPower());
    s = stepPlayer(s, inp({ jump: true }));
    while (s.y > 0) s = stepPlayer(s, NO_INPUT);
    expect(s.airJumpUsed).toBe(0);
    s = airborne(s);
    s = stepPlayer(s, inp({ jump: true }));
    expect(s.vy).toBeGreaterThan(0);
  });
});

describe("dive", () => {
  const start = () => createPlayerState({ faceX: 1, faceZ: 0 });
  it("lunges forward along facing, then locks on the ground", () => {
    let s = stepPlayer(start(), inp({ dive: true }));
    expect(s.dive).toBe(DIVE_LUNGE);
    s = run(s, secs(TUNING.diveLungeTime) - 1, {});
    expect(s.dive).toBe(DIVE_GROUND);
    expect(s.x).toBeCloseTo(TUNING.moveSpeed * TUNING.diveSpeedMultiplier * TUNING.diveLungeTime, 5);
    const x = s.x;
    s = run(s, 5, { moveX: -1, jump: true, sprint: true, dive: true });
    expect(s.x).toBe(x);
    expect(s.y).toBe(0);
  });
  it("lasts about 0.7 s on the ground, then enforces a cooldown", () => {
    let s = run(stepPlayer(start(), inp({ dive: true })), secs(TUNING.diveLungeTime) - 1, {});
    s = run(s, secs(TUNING.diveGroundTime) - 1, {});
    expect(s.dive).toBe(DIVE_GROUND);
    s = stepPlayer(s, NO_INPUT);
    expect(s.dive).toBe(DIVE_NONE);
    expect(stepPlayer(s, inp({ dive: true })).dive).toBe(DIVE_NONE);
    s = run(s, secs(TUNING.diveCooldown), {});
    expect(stepPlayer(s, inp({ dive: true })).dive).toBe(DIVE_LUNGE);
  });
  it("lunge scales with the speed multiplier", () => {
    const s = run(createPlayerState({ faceX: 1, faceZ: 0, speedMul: 2 }), 3, { dive: true });
    expect(s.x).toBeCloseTo(TUNING.moveSpeed * 2 * TUNING.diveSpeedMultiplier * 3 * TICK_DT, 5);
  });
  it("cannot start in mid-air", () => {
    const air = stepPlayer(createPlayerState(), inp({ jump: true }));
    expect(stepPlayer(air, inp({ dive: true })).dive).toBe(DIVE_NONE);
  });
});

describe("slide", () => {
  const sprinting = (o: Partial<PlayerState> = {}) => createPlayerState({ faceX: 1, faceZ: 0, ...o });
  const step = (s: PlayerState, i: PlayerInput) => stepPlayer(s, i, TICK_DT, OPEN);
  const go = { moveX: 1, sprint: true, slide: true };
  const sprintSpeed = TUNING.moveSpeed * TUNING.sprintMultiplier;

  it("starts only while sprinting and moving", () => {
    expect(step(sprinting(), inp({ ...go, sprint: false })).slide).toBe(0);
    expect(step(sprinting(), inp({ ...go, moveX: 0 })).slide).toBe(0);
    expect(step(sprinting(), inp(go)).slide).toBe(1);
  });
  it("needs stamina and the ground", () => {
    expect(step(sprinting({ stamina: 0 }), inp(go)).slide).toBe(0);
    const air = step(sprinting(), inp({ jump: true }));
    expect(step(air, inp(go)).slide).toBe(0);
  });
  it("keeps sprint speed for about 0.7 s and drains stamina at the sprint rate", () => {
    const ticks = secs(TUNING.slideTime);
    const s = run(sprinting(), ticks, go);
    expect(s.x).toBeCloseTo(sprintSpeed * ticks * TICK_DT, 5);
    expect(s.stamina).toBeCloseTo(1 - TUNING.staminaDrainPerSec * ticks * TICK_DT, 5);
    expect(s.slide).toBe(0);
  });
  it("cannot jump or dive mid-slide", () => {
    const s = run(sprinting(), 3, go);
    const n = step(s, inp({ ...go, jump: true, dive: true }));
    expect(n.y).toBe(0);
    expect(n.dive).toBe(DIVE_NONE);
  });
  it("blends back to run speed without a jump in speed", () => {
    let s = run(sprinting(), secs(TUNING.slideTime), go);
    const speeds: number[] = [];
    for (let n = 0; n < secs(TUNING.slideBlendTime) + 2; n++) {
      const before = s.x;
      s = step(s, inp({ moveX: 1 }));
      speeds.push((s.x - before) / TICK_DT);
    }
    expect(speeds[0]).toBeLessThanOrEqual(sprintSpeed + 1e-6);
    for (let n = 1; n < speeds.length; n++) expect(speeds[n - 1]! - speeds[n]!).toBeLessThan(sprintSpeed / 3);
    expect(speeds.at(-1)).toBeCloseTo(TUNING.moveSpeed, 5);
  });
  it("continues into a sprint when sprint is still held", () => {
    let s = run(sprinting(), secs(TUNING.slideTime), go);
    s = run(s, secs(TUNING.slideBlendTime) + 1, { moveX: 1, sprint: true });
    const before = s.x;
    s = step(s, inp({ moveX: 1, sprint: true }));
    expect((s.x - before) / TICK_DT).toBeCloseTo(sprintSpeed, 5);
  });
  it("has a 1 s cooldown after it ends", () => {
    let s = run(sprinting(), secs(TUNING.slideTime), go);
    expect(s.slide).toBe(0);
    expect(step(s, inp(go)).slide).toBe(0);
    s = run(s, secs(TUNING.slideCooldown) - 2, { moveX: 1, sprint: true });
    expect(step(s, inp(go)).slide).toBe(0);
    s = step(s, inp({ moveX: 1, sprint: true }));
    expect(step(s, inp(go)).slide).toBe(1);
  });
  it("works for the chaser's speed multiplier too", () => {
    const s = run(sprinting({ speedMul: TUNING.chaserSpeedMultiplier }), 3, go);
    expect(s.x).toBeCloseTo(sprintSpeed * TUNING.chaserSpeedMultiplier * 3 * TICK_DT, 5);
  });
});

describe("slide openings", () => {
  const GAP = { center: 0, halfWidth: 1.25, clearance: 1 };
  // A wall across x = 10 (long axis along z), 1 thick and 3 tall, with a gap in the middle.
  const WALLED: MapDef = {
    ...OPEN,
    walls: [{ x: 10, z: 0, angle: Math.PI / 2, halfLength: 6, halfThickness: 0.5, height: 3, walkableTop: true, openings: [GAP] }],
  };
  const sprintSpeed = TUNING.moveSpeed * TUNING.sprintMultiplier;
  const slideGo = { moveX: 1, sprint: true, slide: true };
  const from = (x: number, z = 0) => createPlayerState({ x, z, faceX: 1, faceZ: 0 });

  it("blocks walking and sprinting into an opening", () => {
    for (const sprint of [false, true]) {
      const s = run(from(5), secs(3), { moveX: 1, sprint }, WALLED);
      expect(s.x).toBeLessThanOrEqual(10 - 0.5 - PLAYER_RADIUS + 1e-6);
    }
  });
  it("blocks jumping and diving into an opening", () => {
    let s = from(5);
    for (let n = 0; n < secs(3); n++) s = stepPlayer(s, inp({ moveX: 1, sprint: true, jump: n % 20 === 0 }), TICK_DT, WALLED);
    expect(s.x).toBeLessThan(10);
    s = run(from(5), secs(3), { moveX: 1, dive: true }, WALLED);
    expect(s.x).toBeLessThan(10);
  });
  it("lets a slide through an opening, and only at the opening", () => {
    const through = run(from(10 - 0.5 - sprintSpeed * 0.35), secs(1.5), slideGo, WALLED);
    expect(through.x).toBeGreaterThan(10 + 0.5);
    const beside = run(from(10 - 0.5 - sprintSpeed * 0.35, 3), secs(1.5), slideGo, WALLED);
    expect(beside.x).toBeLessThan(10);
  });
  it("keeps sliding until clear when the slide would end inside the wall", () => {
    // Timed so the 0.7 s of slide runs out with the body in the middle of the wall.
    let s = from(10 - sprintSpeed * TUNING.slideTime);
    let stood = false;
    for (let n = 0; n < secs(2); n++) {
      s = stepPlayer(s, inp(slideGo), TICK_DT, WALLED);
      if (s.slide === 0 && Math.abs(s.x - 10) < 0.5 + PLAYER_RADIUS) stood = true;
    }
    expect(stood).toBe(false);
    expect(s.x).toBeGreaterThan(10 + 0.5);
  });
  it("stops extending after the cap even if still under an opening", () => {
    // A slide aimed along the wall's length at the gap's edge-line never clears it in time.
    const along = { ...WALLED, walls: [{ ...WALLED.walls[0]!, halfLength: 60, openings: [{ ...GAP, halfWidth: 50 }] }] };
    let s = createPlayerState({ x: 10, z: -20, faceX: 0, faceZ: 1 });
    // Inside the wall's footprint, lined up with the long gap: pushed out, so it ends within the cap.
    for (let n = 0; n < secs(TUNING.slideTime + TUNING.slideMaxExtension + 0.5); n++) s = stepPlayer(s, inp({ moveZ: 1, sprint: true, slide: n === 0 }), TICK_DT, along);
    expect(s.slide).toBe(0);
  });
  it("does not extend a slide that ends in the open", () => {
    const s = run(from(0), secs(TUNING.slideTime), slideGo, WALLED);
    expect(s.slide).toBe(0);
  });
  it("lets a body stand on the roof above an opening, and slide under it", () => {
    const roof = { ...from(10), y: 3 };
    let s = stepPlayer(roof, inp(), TICK_DT, WALLED);
    expect(s.y).toBe(3);
    s = stepPlayer(from(10), inp(), TICK_DT, WALLED);
    expect(s.y).toBe(0);
  });
  it("opens up Map 1 and Map 2 evenly", () => {
    const gaps1 = MAP_1.walls.filter((w) => w.openings?.length);
    expect(gaps1.length).toBe(8);
    expect(MAP_1.walls.filter((w) => w.halfLength === 3 && w.openings).length).toBe(4);
    const gaps2 = MAP_2.cover!.filter((c) => c.openings?.length);
    for (const kind of ["arc", "block"]) {
      const all = MAP_2.cover!.filter((c) => c.kind === kind);
      const withGap = gaps2.filter((c) => c.kind === kind);
      expect(withGap.length).toBeGreaterThanOrEqual(Math.floor(all.length / 2));
      expect(withGap.length).toBeLessThanOrEqual(Math.ceil(all.length / 2));
    }
    expect(gaps2.some((c) => c.kind === "pillar")).toBe(false);
  });
  it("slides through a Map 2 arc and a Map 2 block, and is blocked on foot", () => {
    for (const kind of ["arc", "block"]) {
      const c = MAP_2.cover!.find((p) => p.kind === kind && p.openings)!;
      const mid = c.kind === "arc" ? { x: c.cx + Math.cos(c.openings![0]!.center) * c.radius, z: c.cz + Math.sin(c.openings![0]!.center) * c.radius } : { x: c.kind === "block" ? c.x : 0, z: c.kind === "block" ? c.z : 0 };
      // Approach along the piece's across direction: radially for an arc, along the block's v axis.
      const dir = c.kind === "arc" ? { x: -Math.cos(c.openings![0]!.center), z: -Math.sin(c.openings![0]!.center) } : { x: -Math.sin((c as { angle: number }).angle), z: Math.cos((c as { angle: number }).angle) };
      const start = { x: mid.x - dir.x * 4, z: mid.z - dir.z * 4 };
      const go = (extra: Partial<PlayerInput>) => {
        let s = createPlayerState({ x: start.x, y: groundHeight(MAP_2, start.x, start.z), z: start.z, faceX: dir.x, faceZ: dir.z });
        for (let n = 0; n < secs(2); n++) s = stepPlayer(s, inp({ moveX: dir.x, moveZ: dir.z, sprint: true, ...extra }), TICK_DT, MAP_2);
        return Math.hypot(s.x - mid.x, s.z - mid.z) * Math.sign((s.x - mid.x) * dir.x + (s.z - mid.z) * dir.z);
      };
      expect(go({}), `${kind} on foot`).toBeLessThan(0);
      expect(go({ slide: true }), `${kind} sliding`).toBeGreaterThan(1);
    }
  });
});

describe("sanitizeInput", () => {
  it("replaces junk and clamps length", () => {
    expect(sanitizeInput({ moveX: NaN, moveZ: Infinity })).toMatchObject({ moveX: 0, moveZ: 0, sprint: false });
    expect(sanitizeInput(undefined).jump).toBe(false);
    expect(sanitizeInput({ moveX: 100, moveZ: 0 }).moveX).toBe(1);
    expect(sanitizeInput({ sprint: "yes" as unknown as boolean }).sprint).toBe(false);
  });
});

describe("Predictor", () => {
  it("replays unacknowledged inputs on top of server state, matching the server exactly", () => {
    const inputs = Array.from({ length: 10 }, (_, n) => inp({ seq: n + 1, moveX: 1, sprint: n > 3 }));
    const client = new Predictor(createPlayerState(), MAP_1);
    let server = createPlayerState();
    for (const i of inputs) client.apply(i);
    for (const i of inputs.slice(0, 6)) server = stepPlayer(server, i);
    client.reconcile(server, 6);
    expect(client.pendingCount).toBe(4);
    let truth = createPlayerState();
    for (const i of inputs) truth = stepPlayer(truth, i);
    expect(client.state).toEqual(truth);
  });
  it("corrects to the server when it disagrees", () => {
    const client = new Predictor(createPlayerState(), MAP_1);
    client.apply(inp({ seq: 1, moveX: 1 }));
    client.apply(inp({ seq: 2, moveX: 1 }));
    const corrected = client.reconcile(createPlayerState({ x: -5 }), 1);
    expect(corrected.x).toBeCloseTo(-5 + TUNING.moveSpeed * TICK_DT, 5);
  });
});

describe("SnapshotBuffer", () => {
  it("interpolates between snapshots and clamps at the ends", () => {
    const b = new SnapshotBuffer();
    expect(b.sample(0)).toBeUndefined();
    b.push({ t: 100, x: 0, y: 0, z: 0 });
    b.push({ t: 200, x: 10, y: 2, z: -4 });
    expect(b.sample(150)).toEqual({ x: 5, y: 1, z: -2 });
    expect(b.sample(0)).toMatchObject({ x: 0 });
    expect(b.sample(999)).toMatchObject({ x: 10 });
  });
});

const CENTER: PlayerState = createPlayerState();
const runMap = (ticks: number, input: Partial<PlayerInput>, from: PlayerState = CENTER) =>
  run(from, ticks, input, MAP_1);

/** Steer toward (tx, tz) until within 0.3 or out of ticks. */
function walkTo(from: PlayerState, tx: number, tz: number, maxTicks = TICK_RATE * 20): PlayerState {
  let s = from;
  for (let n = 0; n < maxTicks; n++) {
    const dx = tx - s.x;
    const dz = tz - s.z;
    if (Math.hypot(dx, dz) < 0.3) break;
    s = stepPlayer(s, inp({ moveX: dx, moveZ: dz }));
  }
  return s;
}

const onGround = (x: number, z: number): PlayerState => createPlayerState({ x, z, y: groundHeight(MAP_1, x, z) });

describe("Map 1 boundary", () => {
  it("stays inside the arena boundary", () => {
    const s = runMap(TICK_RATE * 120, { moveX: 1, moveZ: 1 });
    expect(Math.hypot(s.x, s.z)).toBeLessThanOrEqual(MAP_1.outerRadius - PLAYER_RADIUS + 1e-6);
  });
  it("jumping on flat Map 1 ground lands back on it", () => {
    const s = runMap(TICK_RATE * 2, {}, stepPlayer(CENTER, inp({ jump: true }), TICK_DT, MAP_1));
    expect(s).toMatchObject({ y: MAP_1.rings[0]!.y, vy: 0 });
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
    const s = runMap(TICK_RATE * 10, { moveX: Math.cos(dir), moveZ: Math.sin(dir) });
    expect(s.y).toBe(MAP_1.rings[0]!.y);
    expect(Math.hypot(s.x, s.z)).toBeLessThanOrEqual(MAP_1.rings[0]!.outerRadius);
  });

  it("blocks climbing the side of a ramp", () => {
    const r = MAP_1.ramps[0]!;
    const side = r.width / 2 + 1;
    const start = onGround(r.x - Math.sin(r.angle) * side, r.z + Math.cos(r.angle) * side);
    // Walk straight across into the ramp's flank.
    const s = runMap(TICK_RATE * 2, { moveX: Math.sin(r.angle), moveZ: -Math.cos(r.angle) }, start);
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
        const end = runMap(TICK_RATE * 3, { moveX: side * -s, moveZ: side * c }, start);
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
    const end = runMap(10, { moveX: c - s, moveZ: s + c }, start);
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
        const after = stepPlayer(spawnState(p), NO_INPUT);
        expect([after.x, after.y, after.z]).toEqual([p.x, groundHeight(MAP_1, p.x, p.z), p.z]);
      }
    }
  });

  it("puts the chaser at the center, on the lowest ring", () => {
    const s = spawnState(MAP_1.chaserSpawn);
    expect(s).toMatchObject({ x: 0, y: 0, z: 0 });
  });

  it("never spawns a runner overlapping a wall", () => {
    for (let n = 1; n <= 8; n++) {
      for (const p of runnerSpawns(MAP_1, n)) {
        const moved = runMap(1, { moveX: 1e-6, moveZ: 0 }, spawnState(p));
        expect(Math.hypot(moved.x - p.x, moved.z - p.z)).toBeLessThan(1e-3);
      }
    }
  });
});


describe("body-aware ledges", () => {
  // Highest ground under the body's rim, sampled every 5°. Finer sampling only finds overlaps under a
  // millimetre deep (0.4 m radius) and made the cliff sweep below time out on slow CI runners.
  const RIM_SAMPLES = 72;
  const maxUnder = (x: number, z: number) => {
    let m = groundHeight(MAP_1, x, z);
    for (let i = 0; i < RIM_SAMPLES; i++) {
      const a = (i / RIM_SAMPLES) * Math.PI * 2;
      m = Math.max(m, groundHeight(MAP_1, x + Math.cos(a) * (PLAYER_RADIUS - 0.02), z + Math.sin(a) * (PLAYER_RADIUS - 0.02)));
    }
    return m;
  };

  it("never lets the body circle overlap higher ground when running at ring cliffs from any angle", () => {
    for (let k = 0; k < 48; k++) {
      const dir = (k / 48) * Math.PI * 2 + 0.013;
      for (const sprint of [false, true]) {
        let s = onGround(Math.cos(dir) * 8, Math.sin(dir) * 8);
        for (let t = 0; t < TICK_RATE * 6; t++) {
          s = stepPlayer(s, { moveX: Math.cos(dir), moveZ: Math.sin(dir), sprint });
          // Airborne (e.g. dropping off a ramp's side) is not a clipping case.
          if (s.vy === 0 && s.y === groundHeight(MAP_1, s.x, s.z)) expect(maxUnder(s.x, s.z) - s.y).toBeLessThanOrEqual(MAX_STEP_UP + 0.1);
        }
      }
    }
    // 96 runs of 6 s of real simulation: about 1 s on a dev machine, about 3x that on a busy CI runner.
  }, 15_000);

  it("keeps the body clear of a ramp flank", () => {
    const r = MAP_1.ramps[0]!;
    const side = r.width / 2 + 1;
    const start = onGround(r.x - Math.sin(r.angle) * side, r.z + Math.cos(r.angle) * side);
    let s = start;
    for (let t = 0; t < TICK_RATE * 2; t++) {
      s = stepPlayer(s, { moveX: Math.sin(r.angle), moveZ: -Math.cos(r.angle) });
      expect(maxUnder(s.x, s.z) - s.y).toBeLessThanOrEqual(MAX_STEP_UP + 0.25);
    }
  });

  it("still slides along a ring cliff at an angle", () => {
    // Between ramps at 45°: run at the cliff diagonally, tangential motion must continue.
    const a = Math.PI / 4;
    let s = onGround(Math.cos(a) * 10, Math.sin(a) * 10);
    const tx = -Math.sin(a);
    const tz = Math.cos(a);
    const before = s;
    for (let t = 0; t < TICK_RATE; t++) {
      s = stepPlayer(s, { moveX: Math.cos(a) * 0.5 + tx * 0.5, moveZ: Math.sin(a) * 0.5 + tz * 0.5 });
    }
    expect((s.x - before.x) * tx + (s.z - before.z) * tz).toBeGreaterThan(1);
    expect(s.y).toBe(0);
  });

  it("still walks up every ramp", () => {
    for (const r of MAP_1.ramps) {
      const c = Math.cos(r.angle);
      const sn = Math.sin(r.angle);
      let s = onGround(r.x - c * (r.length / 2 + 0.5), r.z - sn * (r.length / 2 + 0.5));
      s = { ...s, y: groundHeight(MAP_1, s.x, s.z) };
      for (let t = 0; t < TICK_RATE * 3; t++) s = stepPlayer(s, { moveX: c, moveZ: sn });
      expect(s.y).toBeCloseTo(r.highY, 5);
    }
  });

  it("scales player radius, catch margin and catch height by one size scale", () => {
    expect(PLAYER_SCALE).toBe(1.5);
    expect(PLAYER_RADIUS).toBe(0.5 * PLAYER_SCALE);
    expect(TUNING.catchMargin).toBeCloseTo(0.3 * PLAYER_SCALE);
    expect(TUNING.catchHeight).toBeCloseTo(1.5 * PLAYER_SCALE);
  });
});

describe("Map 1 border wall", () => {
  it("is a real ring collider with a visible size", () => {
    expect(MAP_1.border).toMatchObject({ innerRadius: MAP_1.outerRadius });
    expect(MAP_1.border!.height).toBeGreaterThan(0);
  });

  it("keeps players inside from every direction, sliding along it", () => {
    for (let k = 0; k < 24; k++) {
      const dir = (k / 24) * Math.PI * 2;
      const s = runMap(TICK_RATE * 10, { moveX: Math.cos(dir), moveZ: Math.sin(dir), sprint: true }, onGround(Math.cos(dir) * 26, Math.sin(dir) * 26));
      expect(Math.hypot(s.x, s.z)).toBeLessThanOrEqual(MAP_1.border!.innerRadius - PLAYER_RADIUS + 1e-6);
    }
    // Tangential run along the wall keeps moving.
    const start = onGround(27.4, 0);
    const end = runMap(TICK_RATE, { moveX: 0.3, moveZ: 1 }, start);
    expect(Math.hypot(end.x - start.x, end.z - start.z)).toBeGreaterThan(3);
  });
});

describe("Map 2 slopes", () => {
  const walk = (from: { x: number; z: number }, input: Partial<PlayerInput>, seconds: number) =>
    run(spawnState(from, MAP_2), secs(seconds), input, MAP_2);
  it("can be walked up at normal speed", () => {
    // From r=30 outward along +x: 5 units of flat then the 10 unit slope, 15 units in 2.5 s.
    const s = walk({ x: 30, z: 0 }, { moveX: 1 }, 2.5);
    expect(s.x).toBeCloseTo(30 + 2.5 * TUNING.moveSpeed, 1);
    expect(s.y).toBeCloseTo(groundHeight(MAP_2, s.x, s.z), 5);
    expect(s.y).toBeCloseTo(4);
  });
  it("can be walked down at normal speed and stays on the ground", () => {
    let s = spawnState({ x: 50, z: 0 }, MAP_2);
    for (let n = 0; n < secs(2.5); n++) {
      s = stepPlayer(s, inp({ moveX: -1 }), TICK_DT, MAP_2);
      expect(s.y).toBeCloseTo(groundHeight(MAP_2, s.x, s.z), 5);
    }
    expect(s.x).toBeCloseTo(50 - 2.5 * TUNING.moveSpeed, 1);
    expect(s.y).toBe(0);
  });
  it("can be walked up and down the outer slope too, along a line clear of cover", () => {
    // Along +x at z=0 the cover is out of the way between r=70 and r=90.
    const up = walk({ x: 72, z: 0 }, { moveX: 1 }, 3);
    expect(up.y).toBeCloseTo(groundHeight(MAP_2, up.x, up.z), 5);
    expect(up.x).toBeCloseTo(72 + 3 * TUNING.moveSpeed, 1);
    expect(up.y).toBe(8);
    const down = walk({ x: 90, z: 0 }, { moveX: -1 }, 3);
    expect(down.x).toBeCloseTo(90 - 3 * TUNING.moveSpeed, 1);
    expect(down.y).toBe(4);
  });
  it("can be sprinted up and down on both slopes in every direction", () => {
    for (let k = 0; k < 8; k++) {
      const a = (Math.PI * 2 * k) / 8;
      const dir = { moveX: Math.cos(a), moveZ: Math.sin(a), sprint: true };
      const up = walk({ x: Math.cos(a) * 30, z: Math.sin(a) * 30 }, dir, 3.5);
      expect(Math.hypot(up.x, up.z)).toBeGreaterThan(46);
      const back = walk({ x: up.x, z: up.z }, { ...dir, moveX: -dir.moveX, moveZ: -dir.moveZ }, 4);
      expect(Math.hypot(back.x, back.z)).toBeLessThanOrEqual(30 + 1e-6);
    }
  });
});

/** Map 2 without ladders, so running at a piece is blocked rather than climbed. */
const MAP_2_PLAIN: MapDef = { ...MAP_2, ladders: [] };

describe("Map 2 cover and border collision", () => {
  const cover = MAP_2.cover!;
  const pick = (kind: string) => cover.find((c) => c.kind === kind)!;
  const around = (c: (typeof cover)[number]) => {
    const p = c.kind === "arc" ? { x: c.cx + Math.cos((c.startAngle + c.endAngle) / 2) * c.radius, z: c.cz + Math.sin((c.startAngle + c.endAngle) / 2) * c.radius } : { x: c.x, z: c.z };
    return p;
  };

  it("never lets a body overlap any piece, whatever way it runs at it", () => {
    for (const kind of ["pillar", "arc", "block"]) {
      const c = pick(kind);
      const mid = around(c);
      for (let k = 0; k < 16; k++) {
        const a = (Math.PI * 2 * k) / 16;
        // Start 8 units out from the piece's middle and run straight through it.
        let s = spawnState({ x: mid.x + Math.cos(a) * 8, z: mid.z + Math.sin(a) * 8 }, MAP_2);
        for (let n = 0; n < secs(3); n++) {
          s = stepPlayer(s, inp({ moveX: -Math.cos(a), moveZ: -Math.sin(a), sprint: true }), TICK_DT, MAP_2_PLAIN);
          expect(distanceToCover(c, s.x, s.z), `${kind} from ${k}`).toBeGreaterThanOrEqual(PLAYER_RADIUS - 1e-6);
        }
      }
    }
  });

  it("lets a body slide along a pillar instead of sticking", () => {
    const c = pick("pillar") as Extract<(typeof cover)[number], { kind: "pillar" }>;
    // Aim slightly off-center so the push-out has a sideways component.
    const start = { x: c.x - 6, z: c.z + 0.6 };
    let s = spawnState(start, MAP_2);
    for (let n = 0; n < secs(1.5); n++) s = stepPlayer(s, inp({ moveX: 1 }), TICK_DT, MAP_2_PLAIN);
    expect(s.x).toBeGreaterThan(c.x + 0.5); // got past it
    expect(distanceToCover(c, s.x, s.z)).toBeGreaterThanOrEqual(PLAYER_RADIUS - 1e-6);
  });

  it("slides along a curved wall and a rounded block", () => {
    for (const kind of ["arc", "block"]) {
      const c = pick(kind);
      const mid = around(c);
      let s = spawnState({ x: mid.x - 8, z: mid.z + 0.3 }, MAP_2);
      let moved = 0;
      for (let n = 0; n < secs(1); n++) {
        const before = s;
        s = stepPlayer(s, inp({ moveX: 1, moveZ: 0.3 }), TICK_DT, MAP_2_PLAIN);
        moved += Math.hypot(s.x - before.x, s.z - before.z);
      }
      expect(moved).toBeGreaterThan(0);
      expect(distanceToCover(c, s.x, s.z)).toBeGreaterThanOrEqual(PLAYER_RADIUS - 1e-6);
    }
  });

  it("keeps players inside the border wall and lets them slide along it", () => {
    for (let k = 0; k < 8; k++) {
      const a = (Math.PI * 2 * k) / 8;
      let s = spawnState({ x: Math.cos(a) * 112, z: Math.sin(a) * 112 }, MAP_2);
      let tangent = 0;
      for (let n = 0; n < secs(4); n++) {
        s = stepPlayer(s, inp({ moveX: Math.cos(a + 0.3), moveZ: Math.sin(a + 0.3), sprint: true }), TICK_DT, MAP_2_PLAIN);
        expect(Math.hypot(s.x, s.z)).toBeLessThanOrEqual(MAP_2.border!.innerRadius - PLAYER_RADIUS + 1e-6);
        tangent = Math.atan2(s.z, s.x);
      }
      expect(Math.abs(Math.atan2(Math.sin(tangent - a), Math.cos(tangent - a)))).toBeGreaterThan(0.01);
    }
  });

  it("still pushes a body out when its center starts inside a piece", () => {
    for (const c of cover) {
      const mid = around(c);
      const s = stepPlayer(spawnState(mid, MAP_2), inp(), TICK_DT, MAP_2_PLAIN);
      expect(distanceToCover(c, s.x, s.z)).toBeGreaterThanOrEqual(PLAYER_RADIUS - 1e-6);
    }
  });
});

describe("height-aware collision", () => {
  const BOX_TOP = 3;
  const withPieces = (walkable: boolean): MapDef => ({
    ...OPEN,
    id: "heights",
    // A wall along z at x = 5 (4 long, 1 thick), and a pillar at (0, -10).
    walls: [{ x: 5, z: 0, angle: Math.PI / 2, halfLength: 2, halfThickness: 0.5, height: BOX_TOP, walkableTop: walkable }],
    cover: [{ kind: "pillar", x: 0, z: -10, radius: 1, height: BOX_TOP, walkableTop: walkable }],
  });
  const at = (x: number, y: number, z: number) => createPlayerState({ x, y, z });

  it("blocks a body below the top of a piece", () => {
    const s = run(at(0, 0, 0), secs(2), { moveX: 1 }, withPieces(true));
    expect(s.x).toBeCloseTo(5 - 0.5 - PLAYER_RADIUS, 2);
    const p = run(at(0, 0, -3), secs(2), { moveZ: -1 }, withPieces(true));
    expect(p.z).toBeCloseTo(-10 + 1 + PLAYER_RADIUS, 2);
  });

  it("does not block a body above the top, which lands and stands on it", () => {
    const map = withPieces(true);
    let s = at(3, BOX_TOP + 2, 0);
    s = run(s, secs(1), { moveX: 1 }, map);
    expect(s.x).toBeGreaterThan(5);
    s = run(s, secs(1), {}, map);
    expect(s.x).toBeGreaterThan(4.9);
    if (Math.abs(s.x - 5) <= 0.5) {
      expect(s.y).toBeCloseTo(BOX_TOP, 6);
      expect(s.vy).toBe(0);
    }
  });

  it("stands on a top while its center is over it", () => {
    const map = withPieces(true);
    const s = run(at(5, BOX_TOP + 1, 0), secs(2), {}, map);
    expect(s.y).toBe(BOX_TOP);
    expect(run(s, secs(0.2), { moveZ: 1 }, map).y).toBe(BOX_TOP);
  });

  it("drops off an edge and falls to the ground with no damage", () => {
    const map = withPieces(true);
    const start = at(5, BOX_TOP, 0);
    const s = run(start, secs(2), { moveZ: 1 }, map);
    expect(s.z).toBeGreaterThan(2.5);
    expect(s.y).toBe(0);
    expect(s.vy).toBe(0);
  });

  it("blocks at any height when the top is not walkable", () => {
    const s = run(at(0, BOX_TOP + 2, 0), secs(1), { moveX: 1 }, withPieces(false));
    expect(s.x).toBeLessThan(5 - 0.5);
  });

  it("agrees with a predictor replay (the sim is shared, deterministic)", () => {
    const map = withPieces(true);
    const a = run(at(3, BOX_TOP + 2, 0), secs(3), { moveX: 1 }, map);
    const b = run(at(3, BOX_TOP + 2, 0), secs(3), { moveX: 1 }, map);
    expect(a).toEqual(b);
  });

  it("jumping from beside a tall piece does not climb it", () => {
    const s = run(at(4.0, 0, 0), secs(2), { moveX: 1, jump: true }, withPieces(true));
    expect(s.x).toBeLessThan(5);
  });

  it("accepts openings in map data without changing collision", () => {
    const map: MapDef = { ...OPEN, walls: [{ x: 5, z: 0, angle: Math.PI / 2, halfLength: 2, halfThickness: 0.5, height: 3, openings: [{ center: 0, halfWidth: 1, clearance: 1 }] }] };
    expect(run(at(0, 0, 0), secs(2), { moveX: 1 }, map).x).toBeLessThan(5);
  });
});

describe("glide", () => {
  /** Fall freely from a height for `ticks`, optionally holding jump. */
  const fall = (glide: number, jump: boolean, ticks = 40) => {
    let s = createPlayerState({ y: 30, glide });
    for (let n = 0; n < ticks; n++) s = stepPlayer(s, inp({ jump }));
    return s;
  };
  it("caps the fall speed while jump is held", () => {
    const s = fall(1, true);
    expect(s.vy).toBeCloseTo(-TUNING.glideFallSpeed);
    expect(s.y).toBeGreaterThan(0);
  });
  it("falls normally without holding jump, or without the power-up", () => {
    expect(fall(1, false).vy).toBeLessThan(-TUNING.glideFallSpeed * 2);
    expect(fall(0, true).vy).toBeLessThan(-TUNING.glideFallSpeed * 2);
  });
  it("does not slow a rising jump", () => {
    let s = createPlayerState({ glide: 1 });
    s = stepPlayer(s, inp({ jump: true }));
    expect(s.vy).toBeGreaterThan(0);
  });
});
