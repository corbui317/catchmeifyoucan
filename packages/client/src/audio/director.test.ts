import { describe, expect, it } from "vitest";
import { MAP_1, groundHeight } from "@catchme/shared";
import { AudioDirector, type AudioPlayer } from "./director";
import type { AudioEngine } from "./engine";
import { STRIDE } from "./mix";

function fakeEngine() {
  const calls: string[] = [];
  const rec = (name: string) => () => void calls.push(name);
  const engine = {
    footstep: rec("footstep"), dive: rec("dive"), slide: rec("slide"), catchSound: rec("catch"), ladderRung: rec("rung"),
    countdown: rec("countdown"), heartbeat: rec("heartbeat"), pickup: rec("pickup"), padRefill: rec("padRefill"),
  } as unknown as AudioEngine;
  return { engine, calls };
}

describe("audio director footsteps", () => {
  it("plays footsteps for a player walking on the ground (positions are at the feet)", () => {
    const { engine, calls } = fakeEngine();
    const director = new AudioDirector(engine);
    const z = 5;
    const y = groundHeight(MAP_1, 0, z);
    for (let n = 0; n <= 20; n++) {
      const x = (n * STRIDE) / 4;
      const p: AudioPlayer = { pos: { x, y, z }, role: "runner", caught: false, dive: 0, slide: 0 };
      director.update({ map: MAP_1, now: n / 30, phase: "running", headstartLeft: 0, myId: "me", myDive: 0, mySlide: 0, players: new Map([["me", p]]) });
    }
    expect(calls.filter((c) => c === "footstep").length).toBeGreaterThanOrEqual(4);
  });

  it("plays no footsteps while airborne", () => {
    const { engine, calls } = fakeEngine();
    const director = new AudioDirector(engine);
    const y = groundHeight(MAP_1, 0, 5) + 1;
    for (let n = 0; n <= 20; n++) {
      const p: AudioPlayer = { pos: { x: n, y, z: 5 }, role: "runner", caught: false, dive: 0, slide: 0 };
      director.update({ map: MAP_1, now: n / 30, phase: "running", headstartLeft: 0, myId: "me", myDive: 0, mySlide: 0, players: new Map([["me", p]]) });
    }
    expect(calls).not.toContain("footstep");
  });

  it("plays the slide sound once when a slide starts, with no footsteps during it", () => {
    const { engine, calls } = fakeEngine();
    const director = new AudioDirector(engine);
    const y = groundHeight(MAP_1, 0, 5);
    for (let n = 0; n <= 20; n++) {
      const p: AudioPlayer = { pos: { x: n * STRIDE, y, z: 5 }, role: "runner", caught: false, dive: 0, slide: 1 };
      director.update({ map: MAP_1, now: n / 30, phase: "running", headstartLeft: 0, myId: "me", myDive: 0, mySlide: 1, players: new Map([["me", p]]) });
    }
    expect(calls.filter((c) => c === "slide")).toHaveLength(1);
    expect(calls).not.toContain("footstep");
  });
});

describe("audio director pads", () => {
  it("chirps when a pad is taken and rings when it fills again, but not for the first look at it", () => {
    const { engine, calls } = fakeEngine();
    const director = new AudioDirector(engine);
    const me: AudioPlayer = { pos: { x: 0, y: 0, z: 0 }, role: "runner", caught: false, dive: 0, slide: 0 };
    const frame = (full: boolean) =>
      director.update({ map: MAP_1, now: 0, phase: "running", headstartLeft: 0, myId: "me", myDive: 0, mySlide: 0, players: new Map([["me", me]]), pads: [{ x: 3, y: 0, z: 0, full }] });
    frame(true);
    expect(calls).toEqual([]);
    frame(false);
    frame(false);
    expect(calls).toEqual(["pickup"]);
    frame(true);
    expect(calls).toEqual(["pickup", "padRefill"]);
  });
});

describe("audio director ladders", () => {
  it("knocks on a rung for every stretch climbed, with no footsteps", () => {
    const { engine, calls } = fakeEngine();
    const director = new AudioDirector(engine);
    for (let n = 0; n <= 30; n++) {
      const p: AudioPlayer = { pos: { x: 3, y: n * 0.1, z: 5 }, role: "runner", caught: false, dive: 0, slide: 0, climb: 1 };
      director.update({ map: MAP_1, now: n / 30, phase: "running", headstartLeft: 0, myId: "me", myDive: 0, mySlide: 0, players: new Map([["me", p]]) });
    }
    // 3 units climbed at one knock per 0.6.
    const rungs = calls.filter((c) => c === "rung").length;
    expect(rungs).toBeGreaterThanOrEqual(4);
    expect(rungs).toBeLessThanOrEqual(5);
    expect(calls).not.toContain("footstep");
  });
});
