import { describe, expect, it } from "vitest";
import {
  PLAYER_RADIUS, MAP_1, NO_INPUT, type MapDef, padSites, type RoundOptions, PositionHistory, Round, TICK_RATE, TUNING, chaserViewLagMs, detectCatches, lagTicksFor, touching,
  SCORING, scoreRound, type PlayerInput, type RoundEvent,
} from "./index";

const NONE = new Map<string, PlayerInput>();
const inputFor = (ids: string[], o: Partial<PlayerInput> = {}) =>
  new Map(ids.map((id) => [id, { ...NO_INPUT, seq: 1, ...o }]));

function newRound(seconds = 30, runners = ["r1", "r2"]) {
  return new Round({ chaserId: "c", runnerIds: runners, seconds });
}
/** Run ticks of no input, collecting events. */
function run(round: Round, ticks: number, lagMs = 0): RoundEvent[] {
  const out: RoundEvent[] = [];
  for (let n = 0; n < ticks; n++) out.push(...round.step(NONE, lagMs));
  return out;
}
const skipHeadStart = (r: Round) => run(r, Math.ceil(TUNING.headStartSeconds * TICK_RATE));

describe("round setup", () => {
  it("puts the chaser in the center with the speed bonus and runners on the outer ring", () => {
    const r = newRound();
    const c = r.states.get("c")!;
    expect(Math.hypot(c.x, c.z)).toBeCloseTo(Math.hypot(MAP_1.chaserSpawn.x, MAP_1.chaserSpawn.z));
    expect(c.speedMul).toBe(TUNING.chaserSpeedMultiplier);
    for (const id of ["r1", "r2"]) {
      const s = r.states.get(id)!;
      expect(Math.hypot(s.x, s.z)).toBeCloseTo(MAP_1.runnerSpawnRadius);
      expect(s.speedMul).toBe(1);
    }
  });
});

describe("head start", () => {
  it("freezes the chaser for 5 s, then starts the round", () => {
    const r = newRound();
    const start = { ...r.states.get("c")! };
    const events: RoundEvent[] = [];
    for (let n = 0; n < TUNING.headStartSeconds * TICK_RATE - 1; n++) {
      events.push(...r.step(inputFor(["c", "r1"], { moveX: 1 })));
    }
    expect(r.phase).toBe("headstart");
    expect(r.states.get("c")!.x).toBe(start.x);
    expect(r.states.get("r1")!.x).not.toBeCloseTo(MAP_1.runnerSpawnRadius, 3);
    events.push(...r.step(NONE));
    expect(r.phase).toBe("running");
    expect(events).toContainEqual({ type: "started" });
    r.step(inputFor(["c"], { moveX: 1 }));
    expect(r.states.get("c")!.x).toBeGreaterThan(start.x);
  });

  it("cannot catch during the head start", () => {
    const r = newRound(30, ["r1"]);
    const c = r.states.get("c")!;
    Object.assign(r.states.get("r1")!, { x: c.x + 0.5, y: c.y, z: c.z });
    expect(run(r, TICK_RATE * 2).filter((e) => e.type === "caught")).toEqual([]);
  });
});

describe("catching", () => {
  it("works mid-slide in both directions (runner sliding into chaser, chaser sliding into runner)", () => {
    for (const slider of ["r1", "c"]) {
      const r = newRound(30, ["r1"]);
      skipHeadStart(r);
      const c = r.states.get("c")!;
      Object.assign(r.states.get("r1")!, { x: c.x + 3, y: c.y, z: c.z, faceX: slider === "r1" ? -1 : 1, faceZ: 0 });
      Object.assign(c, { faceX: 1, faceZ: 0 });
      const mover = slider;
      const dir = slider === "r1" ? -1 : 1;
      const events: RoundEvent[] = [];
      for (let n = 0; n < 15 && !events.length; n++) {
        events.push(...r.step(inputFor([mover], { moveX: dir, sprint: true, slide: true })));
      }
      expect(r.states.get(mover)!.slide).toBe(1);
      expect(events).toContainEqual({ type: "caught", runnerId: "r1" });
    }
  });
  it("a touch produces a caught event and the runner stops moving", () => {
    const r = newRound(30, ["r1", "r2"]);
    skipHeadStart(r);
    const c = r.states.get("c")!;
    Object.assign(r.states.get("r1")!, { x: c.x + 1, y: c.y, z: c.z });
    const events = run(r, 1);
    expect(events).toContainEqual({ type: "caught", runnerId: "r1" });
    expect(r.caught.has("r1")).toBe(true);
    expect(r.phase).toBe("running");
    const before = r.states.get("r1")!.x;
    r.step(inputFor(["r1"], { moveX: 1 }));
    expect(r.states.get("r1")!.x).toBe(before);
  });

  it("a near miss inside the forgiveness margin still counts, outside does not", () => {
    const reach = PLAYER_RADIUS * 2 + TUNING.catchMargin;
    for (const [d, expected] of [[reach - 0.01, true], [reach + 0.05, false]] as const) {
      expect(touching({ x: 0, y: 0, z: 0 }, { x: d, y: 0, z: 0 })).toBe(expected);
    }
  });

  it("does not catch a runner who is on another level", () => {
    expect(touching({ x: 0, y: 0, z: 0 }, { x: 0.5, y: TUNING.catchHeight + 1, z: 0 })).toBe(false);
  });

  it("all runners caught ends the round with a chaser win", () => {
    const r = newRound(30, ["r1", "r2"]);
    skipHeadStart(r);
    const c = r.states.get("c")!;
    for (const id of ["r1", "r2"]) Object.assign(r.states.get(id)!, { x: c.x + 1, y: c.y, z: c.z });
    const events = run(r, 1);
    expect(events).toContainEqual({ type: "ended", winner: "chaser" });
    expect(r.phase).toBe("ended");
    expect(r.winner).toBe("chaser");
  });
});

describe("timer", () => {
  it("expiry ends the round with a runner win", () => {
    const r = newRound(10, ["r1"]);
    skipHeadStart(r);
    expect(run(r, 10 * TICK_RATE - 2).filter((e) => e.type === "ended")).toEqual([]);
    expect(r.phase).toBe("running");
    expect(run(r, 2)).toContainEqual({ type: "ended", winner: "runners" });
    expect(r.winner).toBe("runners");
    expect(run(r, 5)).toEqual([]);
  });

  it("counts down only after the head start", () => {
    const r = newRound(60);
    run(r, TICK_RATE);
    expect(r.timeLeft).toBe(60);
    skipHeadStart(r);
    run(r, TICK_RATE);
    expect(r.timeLeft).toBeLessThan(60);
  });
});

describe("lag compensation", () => {
  const near = { x: 1, y: 0, z: 0 };
  const far = { x: 6, y: 0, z: 0 };
  const chaser = { x: 0, y: 0, z: 0 };

  /** History where the runner touched the chaser `ticksAgo` ticks ago and has since run away. */
  function history(ticksAgo: number) {
    const h = new PositionHistory();
    for (let n = 0; n <= ticksAgo; n++) h.record(new Map([["r", n === 0 ? near : far]]));
    // oldest frame is `near`; make the latest frames `far`
    return h;
  }

  it("counts a touch that connected at the chaser's view time within the cap", () => {
    const lag = 150;
    const h = history(lagTicksFor(lag));
    expect(detectCatches(chaser, new Map([["r", far]]), h, lagTicksFor(lag))).toEqual(["r"]);
  });

  it("ignores that touch when the chaser saw no lag", () => {
    const h = history(lagTicksFor(150));
    expect(detectCatches(chaser, new Map([["r", far]]), h, 0)).toEqual([]);
  });

  it("rewinds a full round trip plus interpolation delay plus queue wait", () => {
    expect(chaserViewLagMs(100)).toBe(100 + TUNING.interpolationDelayMs);
    expect(chaserViewLagMs(100, 2)).toBeCloseTo(100 + TUNING.interpolationDelayMs + (2 * 1000) / TICK_RATE);
    expect(chaserViewLagMs(Number.NaN)).toBe(TUNING.interpolationDelayMs);
    expect(chaserViewLagMs(-50, -3)).toBe(TUNING.interpolationDelayMs);
  });

  it("at 100 ms ping, catches a runner the chaser touched on screen 200 ms ago", () => {
    // What the chaser saw is RTT (state over, input back) + interpolation delay old.
    const seenTicksAgo = lagTicksFor(100 + TUNING.interpolationDelayMs);
    const h = history(seenTicksAgo);
    expect(detectCatches(chaser, new Map([["r", far]]), h, lagTicksFor(chaserViewLagMs(100)))).toEqual(["r"]);
    // Rewinding only half the round trip (the old rule) misses that touch.
    expect(detectCatches(chaser, new Map([["r", far]]), h, lagTicksFor(50 + TUNING.interpolationDelayMs))).toEqual([]);
  });

  it("caps the rewind so a huge claimed lag gains nothing extra", () => {
    expect(lagTicksFor(10_000)).toBe(lagTicksFor(TUNING.lagCompCapMs));
    const h = history(lagTicksFor(TUNING.lagCompCapMs) + 6);
    expect(detectCatches(chaser, new Map([["r", far]]), h, lagTicksFor(10_000))).toEqual([]);
  });

  it("end to end: with lag the chaser catches a fleeing runner sooner than without", () => {
    const OPEN: MapDef = {
      id: "open", defaultRoundSeconds: 180, name: "open", rings: [{ innerRadius: 0, outerRadius: 1000, y: 0 }], ramps: [], walls: [],
      outerRadius: 1000, runnerSpawnRadius: 10, chaserSpawn: { x: 0, z: 0 },
    };
    const ticksToCatch = (lagMs: number) => {
      const r = new Round({ chaserId: "c", runnerIds: ["r"], seconds: 600, map: OPEN });
      let seq = 0;
      for (let n = 1; n < 10_000; n++) {
        seq++;
        const ev = r.step(inputFor(["c", "r"], { moveX: 1, seq }), lagMs);
        if (ev.some((e) => e.type === "caught")) return n;
      }
      return Infinity;
    };
    const plain = ticksToCatch(0);
    const lagged = ticksToCatch(200);
    expect(plain).toBeLessThan(Infinity);
    expect(lagged).toBeLessThan(plain);
  });
});

describe("disconnects", () => {
  it("chaser leaving ends the round with no winner", () => {
    const r = newRound();
    expect(r.removePlayer("c")).toContainEqual({ type: "ended", winner: "none" });
    expect(r.winner).toBe("none");
  });
  it("a runner leaving is just removed", () => {
    const r = newRound(30, ["r1", "r2"]);
    const events = r.removePlayer("r1");
    expect(events).toEqual([{ type: "removed", playerId: "r1" }]);
    expect(r.phase).toBe("headstart");
    expect(r.alive).toEqual(["r2"]);
  });
  it("last runner leaving after a catch gives the chaser the win; before any catch, no winner", () => {
    const a = newRound(30, ["r1"]);
    expect(a.removePlayer("r1")).toContainEqual({ type: "ended", winner: "none" });
    const b = newRound(30, ["r1", "r2"]);
    skipHeadStart(b);
    const c = b.states.get("c")!;
    Object.assign(b.states.get("r1")!, { x: c.x + 1, y: c.y, z: c.z });
    run(b, 1);
    expect(b.removePlayer("r2")).toContainEqual({ type: "ended", winner: "chaser" });
  });
});

describe("disconnects and scoring", () => {
  /** Round with r1 caught right after the head start; r2 (and r3) still free. */
  function oneCaught(runners = ["r1", "r2"]) {
    const r = newRound(30, runners);
    skipHeadStart(r);
    const c = r.states.get("c")!;
    Object.assign(r.states.get("r1")!, { x: c.x + 1, y: c.y, z: c.z });
    run(r, 1);
    expect(r.caught.has("r1")).toBe(true);
    return r;
  }

  it("the last free runner leaving gives no catch-everyone bonus", () => {
    const r = oneCaught();
    r.removePlayer("r2");
    const o = r.outcome();
    expect(o.winner).toBe("chaser");
    expect(scoreRound(o).get("c")).toBe(SCORING.chaserPerCatch);
  });

  it("the chaser keeps a catch when the caught runner leaves", () => {
    const r = oneCaught(["r1", "r2", "r3"]);
    r.removePlayer("r1");
    expect(r.outcome().catches).toBe(1);
  });

  it("catching every runner still earns the bonus", () => {
    const r = oneCaught(["r1"]);
    expect(r.winner).toBe("chaser");
    expect(scoreRound(r.outcome()).get("c")).toBe(SCORING.chaserPerCatch + SCORING.chaserCatchAllBonus);
  });
});

describe("pickup pads", () => {
  const pad = padSites(MAP_1)[0]!;
  const onPad = (r: Round, id: string, p = pad) => Object.assign(r.states.get(id)!, { x: p.x, y: p.y, z: p.z, vy: 0 });
  const padRound = (runners = ["r1", "r2"], extra: Partial<RoundOptions> = {}) =>
    new Round({ chaserId: "c", runnerIds: runners, seconds: 300, rng: () => 0, ...extra });

  it("starts with every pad full, rolled from the room's odds", () => {
    const r = padRound();
    expect(r.pickups.pads).toHaveLength(padSites(MAP_1).length);
    expect(r.pickups.pads.every((p) => p.full && p.kind === "doubleJump")).toBe(true);
  });

  it("gives a double jump on touch, even during the head start, and shows it in the player's state", () => {
    const r = padRound();
    onPad(r, "r1");
    const events = r.step(NONE);
    expect(r.phase).toBe("headstart");
    expect(events).toContainEqual({ type: "pickup", playerId: "r1", padIndex: 0, kind: "doubleJump" });
    expect(r.states.get("r1")!.doubleJump).toBe(1);
    expect(r.powerUps.get("r1")).toEqual({ type: "doubleJump", left: TUNING.doubleJumpSeconds });
    expect(r.pickups.pads[0]!.full).toBe(false);
  });

  it("lets the chaser take pickups too", () => {
    const r = padRound();
    onPad(r, "c");
    expect(r.step(NONE)).toContainEqual({ type: "pickup", playerId: "c", padIndex: 0, kind: "doubleJump" });
    expect(r.states.get("c")!.doubleJump).toBe(1);
  });

  it("resolves simultaneous touches to one winner", () => {
    const r = padRound();
    onPad(r, "r1", { ...pad, x: pad.x + 1 });
    onPad(r, "r2", { ...pad, x: pad.x + 0.2 });
    const picks = r.step(NONE).filter((e) => e.type === "pickup");
    expect(picks).toEqual([{ type: "pickup", playerId: "r2", padIndex: 0, kind: "doubleJump" }]);
    expect(r.states.get("r1")!.doubleJump).toBe(0);
  });

  it("lasts about 10 s, then wears off", () => {
    const r = padRound();
    onPad(r, "r1");
    r.step(NONE);
    Object.assign(r.states.get("r1")!, { x: 0, z: -14 });
    run(r, TUNING.doubleJumpSeconds * TICK_RATE - 2);
    expect(r.states.get("r1")!.doubleJump).toBe(1);
    run(r, 2);
    expect(r.states.get("r1")!.doubleJump).toBe(0);
    expect(r.powerUps.has("r1")).toBe(false);
  });

  it("a new pickup replaces the active one and restarts the timer", () => {
    const r = padRound();
    onPad(r, "r1");
    r.step(NONE);
    run(r, 5 * TICK_RATE);
    const other = padSites(MAP_1)[1]!;
    onPad(r, "r1", other);
    r.step(NONE);
    expect(r.powerUps.get("r1")!.left).toBe(TUNING.doubleJumpSeconds);
    expect(r.states.get("r1")!.doubleJump).toBe(1);
  });

  it("refills a taken pad 30 s later", () => {
    const r = padRound();
    onPad(r, "r1");
    r.step(NONE);
    Object.assign(r.states.get("r1")!, { x: 0, z: -14 });
    run(r, TUNING.padRefillSeconds * TICK_RATE - 2);
    expect(r.pickups.pads[0]!.full).toBe(false);
    run(r, 2);
    expect(r.pickups.pads[0]!.full).toBe(true);
  });

  it("gives glide or invulnerability by the roll, one power-up at a time", () => {
    const r = padRound(["r1"], { rng: () => 0.5, odds: { doubleJump: 1, glide: 1, invulnerable: 1 } });
    onPad(r, "r1");
    expect(r.step(NONE)).toContainEqual({ type: "pickup", playerId: "r1", padIndex: 0, kind: "glide" });
    expect(r.states.get("r1")!.glide).toBe(1);
    expect(r.powerUps.get("r1")).toEqual({ type: "glide", left: TUNING.glideSeconds });
    const r2 = padRound(["r1"], { rng: () => 0.9, odds: { doubleJump: 1, glide: 1, invulnerable: 1 } });
    onPad(r2, "r1");
    r2.step(NONE);
    expect(r2.states.get("r1")!.invulnerable).toBe(1);
    expect(r2.powerUps.get("r1")).toEqual({ type: "invulnerable", left: TUNING.invulnerableSeconds });
    // Replacing invulnerability with glide switches the flags.
    const r3 = padRound(["r1"], { rng: () => 0.9, odds: { doubleJump: 1, glide: 1, invulnerable: 1 } });
    onPad(r3, "r1");
    r3.step(NONE);
    r3.pickups.pads[1]!.kind = "glide";
    onPad(r3, "r1", padSites(MAP_1)[1]!);
    r3.step(NONE);
    expect(r3.states.get("r1")).toMatchObject({ glide: 1, invulnerable: 0 });
  });

  it("invulnerability lasts 6 s and then wears off", () => {
    const r = padRound(["r1"], { rng: () => 0.9, odds: { doubleJump: 1, glide: 1, invulnerable: 1 } });
    onPad(r, "r1");
    r.step(NONE);
    Object.assign(r.states.get("r1")!, { x: 0, z: -14 });
    run(r, TUNING.invulnerableSeconds * TICK_RATE - 2);
    expect(r.isInvulnerable("r1")).toBe(true);
    run(r, 2);
    expect(r.isInvulnerable("r1")).toBe(false);
  });

  it("an invulnerable runner can't be caught until it wears off", () => {
    const r = padRound(["r1", "r2"], { rng: () => 0.9, odds: { doubleJump: 1, glide: 1, invulnerable: 1 } });
    onPad(r, "r1");
    r.step(NONE);
    skipHeadStart(r);
    const touch = () => { const c = r.states.get("c")!; Object.assign(r.states.get("r1")!, { x: c.x + 1, y: c.y, z: c.z }); };
    r.powerUps.get("r1")!.left = 0.2;
    touch();
    run(r, 2);
    expect(r.caught.has("r1")).toBe(false);
    for (let n = 0; n < 20 && !r.caught.has("r1"); n++) { touch(); run(r, 1); }
    expect(r.caught.has("r1")).toBe(true);
  });

  it("takes a caught runner's power-up away", () => {
    const r = padRound(["r1", "r2"]);
    onPad(r, "r1");
    r.step(NONE);
    skipHeadStart(r);
    const c = r.states.get("c")!;
    Object.assign(r.states.get("r1")!, { x: c.x + 1, y: c.y, z: c.z });
    run(r, 1);
    expect(r.caught.has("r1")).toBe(true);
    expect(r.powerUps.has("r1")).toBe(false);
    expect(r.states.get("r1")!.doubleJump).toBe(0);
  });

  it("does not let a caught runner take a pickup", () => {
    const r = padRound(["r1", "r2"]);
    skipHeadStart(r);
    const c = r.states.get("c")!;
    Object.assign(r.states.get("r1")!, { x: c.x + 1, y: c.y, z: c.z });
    run(r, 1);
    onPad(r, "r1");
    expect(r.step(NONE).filter((e) => e.type === "pickup")).toEqual([]);
  });

  it("clears pickups and refills every pad when the round ends", () => {
    const r = padRound(["r1"]);
    onPad(r, "r1");
    r.step(NONE);
    r.removePlayer("c");
    expect(r.phase).toBe("ended");
    expect(r.states.get("r1")!.doubleJump).toBe(0);
    expect(r.powerUps.size).toBe(0);
    expect(r.pickups.pads.every((p) => p.full)).toBe(true);
  });

  it("has no pads and no pickups when power-ups are switched off", () => {
    const r = padRound(["r1"], { powerups: false });
    expect(r.pickups.pads).toHaveLength(0);
    onPad(r, "r1");
    expect(r.step(NONE).filter((e) => e.type === "pickup")).toEqual([]);
  });
});

describe("smoke bomb", () => {
  const runnerAt = (r: Round, id: string, x: number, z: number) => Object.assign(r.states.get(id)!, { x, z });
  const holdingRound = () => {
    const r = new Round({ chaserId: "c", runnerIds: ["r1", "r2"], seconds: 30, headStartSeconds: 0, odds: {} });
    r.items.set("r1", "smoke");
    runnerAt(r, "c", 0, 0);
    runnerAt(r, "r1", 10, 10);
    runnerAt(r, "r2", -10, -10);
    return r;
  };
  const hold = (r: Round, use: boolean, aim = { aimX: 1, aimY: 0, aimZ: 0 }) =>
    r.step(new Map([["r1", { ...NO_INPUT, seq: 1, use, ...aim }]]));

  it("throws on release, not on press, and spends the item", () => {
    const r = holdingRound();
    expect(hold(r, true).some((e) => e.type === "smoke")).toBe(false);
    expect(r.smokes).toHaveLength(0);
    const ev = hold(r, false);
    expect(ev.find((e) => e.type === "smoke")).toBeDefined();
    expect(r.smokes).toHaveLength(1);
    expect(r.items.has("r1")).toBe(false);
  });

  it("lands at most 5 units out along the aim, and at the feet when aimed down", () => {
    const r = holdingRound();
    const start = r.states.get("r1")!;
    hold(r, true);
    hold(r, false);
    expect(r.smokes[0]!.x - start.x).toBeCloseTo(TUNING.smokeThrowRange, 0);
    const r2 = holdingRound();
    const s2 = r2.states.get("r1")!;
    hold(r2, true, { aimX: 0, aimY: -1, aimZ: 0 });
    hold(r2, false, { aimX: 0, aimY: -1, aimZ: 0 });
    expect(Math.hypot(r2.smokes[0]!.x - s2.x, r2.smokes[0]!.z - s2.z)).toBeLessThan(0.5);
  });

  it("lasts about 8 seconds", () => {
    const r = holdingRound();
    hold(r, true);
    hold(r, false);
    for (let n = 0; n < TICK_RATE * (TUNING.smokeSeconds - 1); n++) run(r, 1);
    expect(r.smokes).toHaveLength(1);
    for (let n = 0; n < TICK_RATE * 2; n++) run(r, 1);
    expect(r.smokes).toHaveLength(0);
  });

  it("does not throw when caught or knocked down, and keeps the item", () => {
    const r = holdingRound();
    r.states.get("r1")!.stun = 1;
    hold(r, true);
    hold(r, false);
    expect(r.smokes).toHaveLength(0);
    expect(r.items.get("r1")).toBe("smoke");
  });

  it("clears clouds when the round ends", () => {
    const r = holdingRound();
    hold(r, true);
    hold(r, false);
    r.removePlayer("c");
    expect(r.phase).toBe("ended");
    expect(r.smokes).toHaveLength(0);
  });
});
