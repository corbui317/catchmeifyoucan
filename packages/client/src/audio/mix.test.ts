import { describe, expect, it } from "vitest";
import {
  DEFAULT_VOLUMES, HEARTBEAT_FAST_INTERVAL, HEARTBEAT_SLOW_INTERVAL, STRIDE, StepTracker,
  heartbeatInterval, loadVolumes, positionalGain, saveVolumes,
} from "./mix";

const memStore = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe("positional gain", () => {
  it("is full up close, silent far away, and fades monotonically", () => {
    expect(positionalGain(0)).toBe(1);
    expect(positionalGain(100)).toBe(0);
    let prev = 1;
    for (let d = 2; d <= 25; d += 1) {
      const g = positionalGain(d);
      expect(g).toBeLessThanOrEqual(prev);
      prev = g;
    }
  });
});

describe("heartbeat", () => {
  it("beats faster as the chaser gets closer", () => {
    expect(heartbeatInterval(40)).toBeCloseTo(HEARTBEAT_SLOW_INTERVAL);
    expect(heartbeatInterval(1)).toBeCloseTo(HEARTBEAT_FAST_INTERVAL);
    expect(heartbeatInterval(10)).toBeLessThan(heartbeatInterval(20));
    expect(heartbeatInterval(20)).toBeLessThan(heartbeatInterval(30));
  });
});

describe("step tracker", () => {
  it("steps once per stride on the ground and not in the air", () => {
    const t = new StepTracker();
    let steps = 0;
    for (let i = 0; i <= 10; i++) if (t.update({ x: (i * STRIDE) / 2, y: 0, z: 0 }, true)) steps++;
    expect(steps).toBe(5);
    const air = new StepTracker();
    air.update({ x: 0, y: 0, z: 0 }, true);
    expect(air.update({ x: 10, y: 3, z: 0 }, false)).toBe(false);
  });
});

describe("volumes", () => {
  it("persist across reloads and fall back to defaults when missing or corrupt", () => {
    const s = memStore();
    expect(loadVolumes(s)).toEqual(DEFAULT_VOLUMES);
    saveVolumes(s, { music: 0.1, sfx: 0.9 });
    expect(loadVolumes(s)).toEqual({ music: 0.1, sfx: 0.9 });
    s.setItem("catchme.volumes", "not json");
    expect(loadVolumes(s)).toEqual(DEFAULT_VOLUMES);
  });
});
