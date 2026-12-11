import { describe, expect, it } from "vitest";
import {
  PLAYER_RADIUS, MAP_1, NO_INPUT, type MapDef, PositionHistory, Round, TICK_RATE, TUNING, chaserViewLagMs, detectCatches, lagTicksFor, touching,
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
