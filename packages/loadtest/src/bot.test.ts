import { describe, expect, it } from "vitest";
import { rayHitsPlayer, sanitizeInput, shotRay } from "@catchme/shared";
import { botInput, newMemory } from "./bot";
import type { MapSpots } from "./spots";

const seeded = (v: number) => () => v;
const view = (me: object, others: object[], random = seeded(0.5), extra: object = {}) =>
  ({ ...extra, me: { x: 0, z: 0, caught: false, role: "runner", ...me }, others: others.map((o) => ({ x: 0, z: 0, caught: false, role: "runner", ...o })), random }) as Parameters<typeof botInput>[1];

describe("botInput", () => {
  it("numbers inputs in sequence", () => {
    const mem = newMemory(seeded(0.5));
    expect(botInput(mem, view({}, [])).seq).toBe(1);
    expect(botInput(mem, view({}, [])).seq).toBe(2);
  });

  it("chaser heads for the nearest uncaught runner and ignores caught ones", () => {
    const mem = newMemory(seeded(0.5));
    const i = botInput(mem, view({ role: "chaser" }, [{ x: 5 }, { x: -2, caught: true }, { z: 20 }]));
    expect(i.moveX).toBeCloseTo(1);
    expect(i.moveZ).toBeCloseTo(0);
    expect(i.sprint).toBe(true);
  });

  it("chaser dives when a runner is right there", () => {
    const i = botInput(newMemory(seeded(0)), view({ role: "chaser" }, [{ x: 2 }], seeded(0)));
    expect(i.dive).toBe(true);
  });

  it("runner flees a nearby chaser and sprints", () => {
    const i = botInput(newMemory(seeded(0.5)), view({}, [{ role: "chaser", x: 4 }]));
    expect(i.moveX).toBeLessThan(0);
    expect(i.sprint).toBe(true);
  });

  it("caught runners and spectators send no movement", () => {
    for (const me of [{ caught: true }, { role: "spectator" }]) {
      const i = botInput(newMemory(seeded(0.5)), view(me, [{ role: "chaser", x: 3 }]));
      expect([i.moveX, i.moveZ, i.sprint, i.jump, i.dive]).toEqual([0, 0, false, false, false]);
    }
  });

  it("drifts back inward near the outer wall", () => {
    const i = botInput(newMemory(seeded(0.5)), view({ x: 38 }, []));
    expect(i.moveX).toBeLessThan(0.3);
  });

  const spots = (s: Partial<MapSpots>): MapSpots => ({ openings: [], roofs: [], ...s });

  it("heads for a full pad when empty-handed, and ignores empty pads", () => {
    const pads = [{ x: 0, z: 10, full: false }, { x: 20, z: 0, full: true }];
    const i = botInput(newMemory(seeded(0.5)), view({}, [], seeded(0.5), { pads }));
    expect([i.moveX, i.moveZ]).toEqual([1, 0]);
  });

  it("leaves pads alone while holding an item, and while the chaser is close", () => {
    const pads = [{ x: 20, z: 0, full: true }];
    expect(botInput(newMemory(seeded(0.5)), view({ item: "pistol" }, [], seeded(0.5), { pads })).moveX).not.toBe(1);
    expect(botInput(newMemory(seeded(0.5)), view({}, [{ role: "chaser", x: 5 }], seeded(0.5), { pads })).moveX).toBeLessThan(0);
  });

  it("runs at an opening and slides through it", () => {
    const mem = newMemory(seeded(0));
    const extra = { spots: spots({ openings: [{ x: 8, z: 0 }] }) };
    const first = botInput(mem, view({}, [], seeded(0), extra));
    expect(first.moveX).toBeCloseTo(1);
    expect(first.sprint).toBe(true);
    expect(first.slide).toBe(false);
    const close = botInput(mem, view({ x: 6 }, [], seeded(0), extra));
    expect(close.slide).toBe(true);
    expect(close.sprint).toBe(true);
    expect(mem.stats.slides).toBe(1);
    // It does not slide again straight away.
    expect(botInput(mem, view({ x: 6 }, [], seeded(0.5), extra)).slide).toBe(false);
  });

  it("shoots the pistol at the chaser with a fresh press each time", () => {
    const mem = newMemory(seeded(0));
    const v = () => view({ item: "pistol" }, [{ role: "chaser", x: 20 }], seeded(0));
    const a = botInput(mem, v());
    expect(a.use).toBe(true);
    expect(a.aimX).toBeGreaterThan(0.9);
    expect(a.aimZ).toBe(0);
    // The shot, as the server builds it, lands on the chaser's body.
    const ray = shotRay({ x: 0, y: 0, z: 0 }, { faceX: 0, faceZ: 1 }, sanitizeInput(a));
    expect(rayHitsPlayer(ray, { x: 20, y: 0, z: 0 })).toBeDefined();
    expect(botInput(mem, v()).use).toBe(false);
    expect(botInput(mem, v()).use).toBe(true);
  });

  it("chaser shoots a runner but not a caught one", () => {
    const shot = botInput(newMemory(seeded(0)), view({ role: "chaser", item: "pistol" }, [{ z: 15 }], seeded(0)));
    expect(shot.use).toBe(true);
    const none = botInput(newMemory(seeded(0)), view({ role: "chaser", item: "pistol" }, [{ z: 15, caught: true }], seeded(0)));
    expect(none.use).toBe(false);
  });

  it("grapples toward a nearby roof, aiming a little up", () => {
    const i = botInput(newMemory(seeded(0)), view({ item: "grapple" }, [], seeded(0), { spots: spots({ roofs: [{ x: 0, z: -10 }] }) }));
    expect(i.use).toBe(true);
    expect(i.aimZ).toBe(-1);
    expect(i.aimY).toBeGreaterThan(0);
  });

  it("winds up a smoke throw by holding use, then lets go", () => {
    const mem = newMemory(seeded(0));
    const v = () => view({ item: "smoke" }, [{ role: "chaser", x: 6 }], seeded(0));
    const uses = Array.from({ length: 6 }, () => botInput(mem, v()).use);
    expect(uses).toEqual([true, true, true, true, false, true]);
  });

  it("counts pickups and uses from the item slot", () => {
    const mem = newMemory(seeded(0.5));
    for (const item of ["", "grapple", "grapple", "", "smoke", ""]) botInput(mem, view({ item }, []));
    expect(mem.stats.pickups).toEqual({ grapple: 1, smoke: 1 });
    expect(mem.stats.uses).toEqual({ grapple: 1, smoke: 1 });
  });

  it("caught bots hold no item input", () => {
    const i = botInput(newMemory(seeded(0)), view({ caught: true, item: "pistol" }, [{ role: "chaser", x: 5 }], seeded(0)));
    expect([i.use, i.slide]).toEqual([false, false]);
  });
});
