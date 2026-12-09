import { describe, expect, it } from "vitest";
import { botInput, newMemory } from "./bot";

const seeded = (v: number) => () => v;
const view = (me: object, others: object[], random = seeded(0.5)) =>
  ({ me: { x: 0, z: 0, caught: false, role: "runner", ...me }, others: others.map((o) => ({ x: 0, z: 0, caught: false, role: "runner", ...o })), random }) as Parameters<typeof botInput>[1];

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
});
