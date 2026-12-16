import { describe, expect, it } from "vitest";
import { LobbyPractice } from "./lobby-practice";
import { TUNING } from "./config";
import { COURSE, COURSE_BUTTON, LOBBY_MAP, groundHeight, inOpening, coverBounds, surfaceHeight } from "./map";
import { NO_INPUT, createPlayerState, type PlayerInput } from "./sim";
import { PICKUP_TYPES, padSites } from "./pickups";

const onPad = () => {
  const s = padSites(LOBBY_MAP)[0]!;
  return new Map([["a", { x: s.x, y: s.y, z: s.z }]]);
};

describe("lobby room props", () => {
  it("has a ladder, a slide opening and one pad", () => {
    expect(LOBBY_MAP.ladders?.length).toBe(2); // the practice ladder and the course ladder
    expect(LOBBY_MAP.cover?.some((c) => c.openings?.length)).toBe(true);
    expect(padSites(LOBBY_MAP)).toHaveLength(4); // the practice pad and the three course pads
  });

  it("keeps props and the pad clear of the spawn circle and each other", () => {
    const pad = padSites(LOBBY_MAP)[0]!;
    for (const c of LOBBY_MAP.cover!) {
      const b = coverBounds(c);
      expect(Math.hypot(b.x, b.z) - b.radius).toBeGreaterThan(LOBBY_MAP.runnerSpawnRadius - 2);
      expect(Math.hypot(b.x - pad.x, b.z - pad.z) - b.radius).toBeGreaterThan(TUNING.padRadius);
    }
    expect(groundHeight(LOBBY_MAP, pad.x, pad.z)).toBe(0);
  });

  it("puts the ladder at the foot of a walkable roof, not across the opening", () => {
    const l = LOBBY_MAP.ladders![0]!;
    expect(l.topY).toBeGreaterThan(l.baseY);
    const roofs = LOBBY_MAP.cover!.filter((c) => c.walkableTop);
    expect(roofs.length).toBeGreaterThan(0);
    for (const c of LOBBY_MAP.cover!) if (c.openings?.length) expect(inOpening(c, 0, l.x, l.z)).toBe(false);
  });
});

describe("LobbyPractice", () => {
  it("cycles every type, one per grab, whatever the odds", () => {
    const p = new LobbyPractice();
    const got: string[] = [];
    for (let i = 0; i < PICKUP_TYPES.length; i++) {
      const { taken } = p.step(onPad());
      got.push(...taken.map((t) => t.kind));
      p.items.clear();
      for (let t = 0; t < (TUNING.lobbyPadRefillSeconds + 0.1) * 30; t++) p.step(new Map());
    }
    expect(got).toEqual([...PICKUP_TYPES]);
  });

  it("applies power-ups and items, expires power-ups, and clears on request", () => {
    const p = new LobbyPractice();
    expect(p.step(onPad()).taken[0]!.kind).toBe(PICKUP_TYPES[0]);
    expect(p.powerUps.get("a")?.type).toBe(PICKUP_TYPES[0]);
    let expired: string[] = [];
    for (let i = 0; i < 60 * 30 && !expired.length; i++) expired = p.step(new Map()).expired;
    expect(expired).toEqual(["a"]);
    p.items.set("a", "pistol");
    p.powerUps.set("a", { type: "glide", left: 5 });
    p.clear();
    expect(p.items.size + p.powerUps.size).toBe(0);
    expect(p.pickups.pads[0]!.full).toBe(true);
  });
  /** Two players in the middle of the lobby, "a" facing +x with "b" 3 units ahead. */
  const pair = () => new Map([
    ["a", createPlayerState({ x: 0, y: 0, z: 0, faceX: 1, faceZ: 0 })],
    ["b", createPlayerState({ x: 3, y: 0, z: 0 })],
  ]);
  const press = (input: Partial<PlayerInput> = {}) => new Map([["a", { ...NO_INPUT, use: true, ...input }]]);
  const release = () => new Map([["a", { ...NO_INPUT }]]);

  it("fires the pistol on a fresh press and stuns the player hit, as in a round", () => {
    const p = new LobbyPractice();
    const players = pair();
    p.items.set("a", "pistol");
    const [shot] = p.stepItems(press(), players);
    expect(shot).toMatchObject({ type: "shot", shooterId: "a", hitId: "b" });
    expect(players.get("b")!.stun).toBe(TUNING.pistolStunSeconds);
    expect(p.items.has("a")).toBe(false);
  });

  it("wastes a shot on an invulnerable player", () => {
    const p = new LobbyPractice();
    const players = pair();
    players.get("b")!.invulnerable = 1;
    p.items.set("a", "pistol");
    expect(p.stepItems(press(), players)[0]).toMatchObject({ type: "shot", wasted: true });
    expect(players.get("b")!.stun).toBe(0);
  });

  it("throws smoke on release, and the cloud runs out", () => {
    const p = new LobbyPractice();
    const players = pair();
    p.items.set("a", "smoke");
    expect(p.stepItems(press(), players)).toEqual([]);
    expect(p.stepItems(release(), players)[0]).toMatchObject({ type: "smoke", throwerId: "a" });
    expect(p.items.has("a")).toBe(false);
    expect(p.smokes).toHaveLength(1);
    for (let t = 0; t < (TUNING.smokeSeconds + 0.1) * 30; t++) p.step(new Map());
    expect(p.smokes).toHaveLength(0);
  });

  it("pulls with the grapple toward a roof", () => {
    const p = new LobbyPractice();
    const roof = LOBBY_MAP.cover!.find((c) => c.walkableTop)!;
    const b = coverBounds(roof);
    // The props stand behind the +x end zone, so shoot from a few units in front of them.
    const players = new Map([["a", createPlayerState({ x: b.x - 8, y: 0, z: b.z, faceX: 1, faceZ: 0 })]]);
    const o = { x: b.x - 8, y: TUNING.aimOriginHeight, z: b.z };
    const t = { x: b.x, y: roof.height - 0.3, z: b.z };
    const len = Math.hypot(t.x - o.x, t.y - o.y, t.z - o.z);
    p.items.set("a", "grapple");
    const [line] = p.stepItems(press({ aimX: (t.x - o.x) / len, aimY: (t.y - o.y) / len, aimZ: (t.z - o.z) / len }), players);
    expect(line).toMatchObject({ type: "grapple", hit: true });
    expect(players.get("a")!.grapple).toBeGreaterThan(0);
    expect(p.items.has("a")).toBe(false);
  });
});


describe("course pads", () => {
  const sites = padSites(LOBBY_MAP);
  /** The course's pads in order: double jump, grapple, glide; each stands on its platform. */
  const course = [
    { index: 1, kind: "doubleJump", height: COURSE.endHeight },
    { index: 2, kind: "grapple", height: COURSE.ledgeHeight },
    { index: 3, kind: "glide", height: COURSE.grappleHeight },
  ] as const;
  const stand = (index: number) => new Map([["a", { x: sites[index]!.x, y: sites[index]!.y, z: sites[index]!.z }]]);
  const idle = (p: LobbyPractice, seconds: number) => { for (let t = 0; t < seconds * 30; t++) p.step(new Map()); };

  for (const c of course) {
    it(`${c.kind} pad: stands on its platform and always gives ${c.kind}, grab after grab`, () => {
      const p = new LobbyPractice();
      expect(sites[c.index]!.y).toBe(c.height);
      expect(surfaceHeight(LOBBY_MAP, sites[c.index]!.x, sites[c.index]!.z)).toBe(c.height);
      for (let grab = 0; grab < PICKUP_TYPES.length + 1; grab++) {
        p.items.clear();
        const { taken } = p.step(stand(c.index));
        expect(taken.map((t) => t.kind)).toEqual([c.kind]);
        idle(p, TUNING.lobbyPadRefillSeconds + 0.2);
      }
    });

    it(`${c.kind} pad: stays empty for about 3 seconds, then refills`, () => {
      const p = new LobbyPractice();
      p.step(stand(c.index));
      expect(p.pickups.pads[c.index]!.full).toBe(false);
      idle(p, 2.7);
      expect(p.pickups.pads[c.index]!.full).toBe(false);
      idle(p, 0.5);
      expect(p.pickups.pads[c.index]!.full).toBe(true);
      expect(TUNING.lobbyPadRefillSeconds).toBeCloseTo(3);
    });
  }

  it("grapple pad: replaces any held item", () => {
    for (const held of ["pistol", "smoke", "grapple"] as const) {
      const p = new LobbyPractice();
      p.items.set("a", held);
      p.step(stand(2));
      expect(p.items.get("a")).toBe("grapple");
    }
  });

  it("power-up pads: replace the held power-up as usual", () => {
    const p = new LobbyPractice();
    p.step(stand(1));
    expect(p.powerUps.get("a")?.type).toBe("doubleJump");
    idle(p, 3.2);
    p.step(stand(3));
    expect(p.powerUps.get("a")?.type).toBe("glide");
  });

  it("the practice pad still leaves an item pad alone while the slot is full", () => {
    const p = new LobbyPractice();
    p.items.set("a", "pistol");
    // The practice pad cycles, so step it round to an item first.
    const practicePad = sites[0]!;
    for (let k = 0; k < 6 && !(p.pickups.pads[0]!.kind === "pistol"); k++) {
      p.step(new Map([["a", { x: practicePad.x, y: practicePad.y, z: practicePad.z }]]));
      idle(p, TUNING.lobbyPadRefillSeconds + 0.1);
    }
    expect(p.pickups.pads[0]!.kind).toBe("pistol");
    p.step(new Map([["a", { x: practicePad.x, y: practicePad.y, z: practicePad.z }]]));
    expect(p.items.get("a")).toBe("pistol");
    expect(p.pickups.pads[0]!.full).toBe(true);
  });
});

describe("course finish button", () => {
  const on = (id = "a", dy = 0) => new Map([[id, { x: COURSE_BUTTON.x, y: COURSE_BUTTON.y + dy, z: COURSE_BUTTON.z }]]);
  const idle = (p: LobbyPractice, seconds: number) => { for (let t = 0; t < seconds * 30; t++) p.step(new Map()); };

  it("sits on the top platform", () => {
    expect(surfaceHeight(LOBBY_MAP, COURSE_BUTTON.x, COURSE_BUTTON.z)).toBe(COURSE_BUTTON.y);
  });

  it("fires once on stepping on, not again within 3 s, and again after", () => {
    const p = new LobbyPractice();
    expect(p.step(on()).pressed).toBe("a");
    for (let t = 0; t < 80; t++) expect(p.step(on()).pressed).toBeUndefined(); // standing on it for 2.7 s
    let again = -1;
    for (let t = 80; t < 100 && again < 0; t++) if (p.step(on()).pressed) again = t;
    expect(again).toBeGreaterThanOrEqual(85);
    expect(again).toBeLessThanOrEqual(95); // about 3 s after the first press
  });

  it("is pressed by the first of several players, and only by one standing on it", () => {
    const p = new LobbyPractice();
    expect(p.step(new Map([["far", { x: COURSE_BUTTON.x, y: COURSE_BUTTON.y, z: COURSE_BUTTON.z + 3 }]])).pressed).toBeUndefined();
    expect(p.step(on("a", 3)).pressed).toBeUndefined(); // jumping over it
    const both = new Map([...on("a"), ...on("b")]);
    expect(p.step(both).pressed).toBe("a");
    expect(p.step(both).pressed).toBeUndefined();
  });

  it("clear lets it fire again at once", () => {
    const p = new LobbyPractice();
    p.step(on());
    idle(p, 0.2);
    p.clear();
    expect(p.step(on()).pressed).toBe("a");
  });
});
