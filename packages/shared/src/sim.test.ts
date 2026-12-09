import { describe, expect, it } from "vitest";
import {
  DIVE_GROUND, DIVE_LUNGE, DIVE_NONE, NO_INPUT, SnapshotBuffer, TICK_DT, TICK_RATE, TUNING, Predictor,
  createPlayerState, sanitizeInput, stepPlayer, type PlayerInput, type PlayerState,
} from "./index";

const inp = (o: Partial<PlayerInput> = {}): PlayerInput => ({ ...NO_INPUT, ...o });
const secs = (n: number) => Math.round(n * TICK_RATE);

function run(state: PlayerState, ticks: number, input: Partial<PlayerInput>) {
  let s = state;
  for (let n = 0; n < ticks; n++) s = stepPlayer(s, inp(input));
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
    const far = run(createPlayerState(), TICK_RATE * 60, { moveX: 1, moveZ: 1 });
    expect(far.x).toBe(TUNING.arenaHalfSize);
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
    const empty = run(createPlayerState({ x: -TUNING.arenaHalfSize }), secs(1 / TUNING.staminaDrainPerSec) + 2, { moveX: 1, sprint: true });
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
    const client = new Predictor(createPlayerState());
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
    const client = new Predictor(createPlayerState());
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
