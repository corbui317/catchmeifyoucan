import { describe, expect, it } from "vitest";
import {
  MAP_2, NO_INPUT, PLAYER_RADIUS, Round, TICK_DT, TICK_RATE, TUNING, createPlayerState, coverBounds, distanceToCover, inOpening, groundHeight, ladderNormal, ladderOnCover,
  stepPlayer, surfaceHeight, type CoverDef, type MapDef, type PlayerInput, type PlayerState,
} from "./index";

const inp = (o: Partial<PlayerInput> = {}): PlayerInput => ({ ...NO_INPUT, ...o });

const PILLAR: CoverDef = { kind: "pillar", x: 10, z: 0, radius: 1.5, height: 4, walkableTop: true };
const FLAT = { rings: [{ innerRadius: 0, outerRadius: 1000, y: 0 }], ramps: [] };
/** Flat ground with one pillar and a ladder on its -x face (looking toward -x, at the origin). */
const ARENA: MapDef = {
  id: "ladder-test", name: "ladder-test", defaultRoundSeconds: 60, ...FLAT, walls: [], cover: [PILLAR], outerRadius: 1000, runnerSpawnRadius: 10,
  chaserSpawn: { x: 0, z: 0 }, ladders: [ladderOnCover(FLAT, PILLAR, Math.PI, 1.4)],
};
const LADDER = ARENA.ladders![0]!;

function run(state: PlayerState, ticks: number, input: Partial<PlayerInput>, map: MapDef = ARENA) {
  let s = state;
  for (let n = 0; n < ticks; n++) s = stepPlayer(s, inp(input), TICK_DT, map);
  return s;
}
/** A player at the foot of the ladder. */
const atFoot = (o: Partial<PlayerState> = {}) =>
  createPlayerState({ x: LADDER.x + ladderNormal(LADDER).x * (PLAYER_RADIUS + 0.2), z: LADDER.z, ...o });
/** Push toward the face (+x here). */
const INTO = { moveX: 1 };
const AWAY = { moveX: -1 };

describe("ladder data", () => {
  it("sits on the pillar's face and runs from the ground to the top", () => {
    expect(LADDER.x).toBeCloseTo(8.5, 2);
    expect(LADDER.angle).toBeCloseTo(Math.PI);
    expect(LADDER.baseY).toBe(0);
    expect(LADDER.topY).toBe(4);
  });
});

describe("grabbing", () => {
  it("grabs when walking into the face", () => {
    const s = run(atFoot(), 3, INTO);
    expect(s.climb).toBe(1);
    expect(Math.hypot(s.x - LADDER.x, s.z - LADDER.z)).toBeCloseTo(PLAYER_RADIUS, 2);
  });
  it("does not grab without pushing into it", () => {
    expect(run(atFoot(), 5, {}).climb).toBe(0);
    expect(run(atFoot(), 5, { moveZ: 1 }).climb).toBe(0);
  });
  it("does not grab from beside the rails", () => {
    expect(run(atFoot({ z: 3 }), 3, INTO).climb).toBe(0);
  });
  it("does not grab while diving or sliding", () => {
    expect(stepPlayer(atFoot({ dive: 1, diveTimer: 0.3 }), inp(INTO), TICK_DT, ARENA).climb).toBe(0);
    expect(stepPlayer(atFoot({ slide: 1, slideTimer: 0.5 }), inp(INTO), TICK_DT, ARENA).climb).toBe(0);
  });
  it("grabs in the air too, and zeroes the fall", () => {
    const s = stepPlayer(atFoot({ y: 1.5, vy: -6 }), inp(INTO), TICK_DT, ARENA);
    expect(s.climb).toBe(1);
    expect(s.vy).toBe(0);
  });
});

describe("climbing", () => {
  const onLadder = (y = 0) => ({ ...run(atFoot({ y }), 1, INTO), y });
  it("climbs at ladder speed while pushing into the face", () => {
    const s = run(onLadder(), 30, INTO);
    expect(s.y).toBeCloseTo(TUNING.ladderSpeed, 1);
    expect(s.climb).toBe(1);
  });
  it("climbs down when pushing away, and steps off at the foot", () => {
    const s = run(onLadder(2), 30, AWAY);
    expect(s.climb).toBe(0);
    expect(s.y).toBe(0);
  });
  it("holds still with no input", () => {
    const s = run(onLadder(2), 30, {});
    expect(s.y).toBe(2);
    expect(s.climb).toBe(1);
  });
  it("ignores sprint, dive and slide", () => {
    const base = onLadder(1);
    const sprinting = run(base, 15, { ...INTO, sprint: true, dive: true, slide: true });
    const plain = run(base, 15, INTO);
    expect(sprinting.y).toBeCloseTo(plain.y, 6);
    expect(sprinting.dive).toBe(0);
    expect(sprinting.slide).toBe(0);
    expect(sprinting.stamina).toBe(1);
  });
  it("steps onto the roof at the top", () => {
    let s = onLadder();
    while (s.climb > 0) s = run(s, 1, INTO);
    expect(s.y).toBe(4);
    expect(distanceToCover(PILLAR, s.x, s.z)).toBeLessThan(0);
    expect(surfaceHeight(ARENA, s.x, s.z)).toBe(4);
    // And stays up there.
    expect(run(s, 30, {}).y).toBe(4);
  });
  it("lets go on jump, falls, and cannot regrab straight away", () => {
    let s = run(onLadder(2), 1, { jump: true, ...INTO });
    expect(s.climb).toBe(0);
    expect(s.vy).toBeGreaterThan(0);
    s = run(s, 3, INTO);
    expect(s.climb).toBe(0);
    s = run(s, 60, {});
    expect(s.y).toBe(0);
  });
  it("can climb again after letting go", () => {
    let s = run(onLadder(2), 1, { jump: true });
    s = run(s, 60, {});
    s = run({ ...s, x: atFoot().x }, 3, INTO);
    expect(s.climb).toBe(1);
  });
});

describe("catching on a ladder", () => {
  function roundWith(runner: Partial<PlayerState>, chaser: Partial<PlayerState>) {
    const r = new Round({ chaserId: "c", runnerIds: ["r", "far"], seconds: 30, map: ARENA, headStartSeconds: 0 });
    r.states.set("r", createPlayerState(runner));
    r.states.set("far", createPlayerState({ x: -500, z: 500 }));
    r.states.set("c", createPlayerState({ speedMul: 1.1, ...chaser }));
    return r;
  }
  const none = new Map<string, PlayerInput>([["r", NO_INPUT], ["c", NO_INPUT], ["far", NO_INPUT]]);
  const foot = atFoot();

  it("catches a runner on a low rung from the foot, and knocks them off", () => {
    const r = roundWith({ x: foot.x, z: foot.z, y: 1, climb: 1 }, { x: foot.x - 1.2, z: foot.z });
    const events = [...r.step(none), ...r.step(none)];
    expect(events.some((e) => e.type === "caught")).toBe(true);
    expect(r.states.get("r")!.climb).toBe(0);
    // Knocked down, the runner falls to the ground.
    for (let n = 0; n < TICK_RATE * 2; n++) r.step(none);
    expect(r.states.get("r")!.y).toBe(0);
  });
  it("cannot catch a runner higher than catch height", () => {
    const r = roundWith({ x: foot.x, z: foot.z, y: 3.5, climb: 1 }, { x: foot.x - 1.2, z: foot.z });
    expect(r.step(none).some((e) => e.type === "caught")).toBe(false);
    expect(r.states.get("r")!.climb).toBe(1);
  });
});

describe("stunned on a ladder", () => {
  it("lets go when stunned, pushed off the face, and falls without regrabbing", () => {
    const climbing = run(atFoot({ y: 2 }), 3, INTO);
    expect(climbing.climb).toBe(1);
    const hit = { ...climbing, stun: TUNING.pistolStunSeconds };
    const off = stepPlayer(hit, inp(INTO), TICK_DT, ARENA);
    expect(off.climb).toBe(0);
    expect(Math.hypot(off.x - LADDER.x, off.z - LADDER.z)).toBeGreaterThan(Math.hypot(climbing.x - LADDER.x, climbing.z - LADDER.z));
    // Still pushing into the face while knocked down: no regrab, just a fall to the ground.
    const down = run(off, TICK_RATE, INTO);
    expect(down.climb).toBe(0);
    expect(down.y).toBe(0);
  });

  it("is knocked off by a pistol shot", () => {
    const r = new Round({ chaserId: "c", runnerIds: ["r", "shooter"], seconds: 30, map: ARENA, headStartSeconds: 0, odds: {} });
    const climber = run(atFoot({ y: 2 }), 3, INTO);
    r.states.set("r", climber);
    r.states.set("shooter", createPlayerState({ x: 2, z: LADDER.z, faceX: 1, faceZ: 0 }));
    r.states.set("c", createPlayerState({ x: -500, z: 500 }));
    r.items.set("shooter", "pistol");
    const v = { x: climber.x - 2, y: climber.y + TUNING.pistolHitHeight / 2 - TUNING.aimOriginHeight, z: climber.z - LADDER.z };
    const len = Math.hypot(v.x, v.y, v.z);
    const idle = (id: string) => [id, { ...NO_INPUT, seq: 1 }] as const;
    const shot = new Map<string, PlayerInput>([idle("r"), idle("c"), ["shooter", { ...NO_INPUT, seq: 1, use: true, aimX: v.x / len, aimY: v.y / len, aimZ: v.z / len }]]);
    const events = r.step(shot);
    expect(events).toContainEqual(expect.objectContaining({ type: "shot", shooterId: "shooter", hitId: "r" }));
    const idleAll = new Map<string, PlayerInput>([idle("r"), idle("c"), idle("shooter")]);
    r.step(idleAll);
    expect(r.states.get("r")!.climb).toBe(0);
    for (let n = 0; n < TICK_RATE; n++) r.step(idleAll);
    expect(r.states.get("r")!.y).toBe(0);
  });
});

describe("Map 2 ladders", () => {
  const ladders = MAP_2.ladders!;
  it("never stands a ladder across a slide-only opening", () => {
    for (const l of ladders) {
      for (const piece of MAP_2.cover!) {
        const b = coverBounds(piece);
        if (Math.hypot(b.x - l.x, b.z - l.z) > b.radius + 1) continue;
        expect(inOpening(piece, groundHeight(MAP_2, b.x, b.z), l.x, l.z), `ladder at ${l.x.toFixed(1)},${l.z.toFixed(1)}`).toBe(false);
      }
    }
  });
  it("has ladders spread over every terrace", () => {
    expect(ladders.length).toBeGreaterThanOrEqual(15);
    for (const [lo, hi] of [[0, 35], [45, 75], [85, 120]] as const) {
      const n = ladders.filter((l) => Math.hypot(l.x, l.z) >= lo && Math.hypot(l.x, l.z) < hi).length;
      expect(n).toBeGreaterThanOrEqual(2);
    }
  });
  it("puts each ladder on the face of a piece with a walkable top, reaching its top", () => {
    for (const l of ladders) {
      const n = ladderNormal(l);
      const piece = MAP_2.cover!.find((c) => c.walkableTop && Math.abs(distanceToCover(c, l.x, l.z)) < 0.05);
      expect(piece).toBeDefined();
      // Just in front of the face is open ground; a little behind it is the piece.
      expect(distanceToCover(piece!, l.x + n.x * PLAYER_RADIUS, l.z + n.z * PLAYER_RADIUS)).toBeGreaterThanOrEqual(PLAYER_RADIUS - 0.05);
      expect(l.baseY).toBeCloseTo(groundHeight(MAP_2, l.x, l.z), 6);
      expect(l.topY - l.baseY).toBeCloseTo(piece!.height, 6);
    }
  });
  it("can be climbed from the foot to the roof", () => {
    for (const l of ladders) {
      const n = ladderNormal(l);
      const foot = createPlayerState({ x: l.x + n.x * (PLAYER_RADIUS + 0.2), z: l.z + n.z * (PLAYER_RADIUS + 0.2), y: l.baseY });
      let s = foot;
      for (let t = 0; t < TICK_RATE * 6 && (t === 0 || s.climb > 0); t++) s = stepPlayer(s, inp({ moveX: -n.x, moveZ: -n.z }), TICK_DT, MAP_2);
      expect(s.climb).toBe(0);
      expect(s.y).toBe(l.topY);
      expect(surfaceHeight(MAP_2, s.x, s.z)).toBe(l.topY);
    }
  });
});
