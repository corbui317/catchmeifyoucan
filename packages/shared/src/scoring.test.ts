import { describe, expect, it } from "vitest";
import { chaserPoints, pickChaser, runnerPoints, scoreRound } from "./index";

describe("chaser points", () => {
  it("is 1 per catch", () => expect(chaserPoints(2, false)).toBe(2));
  it("is 0 with no catches", () => expect(chaserPoints(0, false)).toBe(0));
  it("adds 3 for catching everyone", () => expect(chaserPoints(3, true)).toBe(6));
});

describe("runner points", () => {
  it("is 0 under 30 s", () => expect(runnerPoints(29.9, false)).toBe(0));
  it("is 1 per full 30 s", () => {
    expect(runnerPoints(30, false)).toBe(1);
    expect(runnerPoints(89, false)).toBe(2);
    expect(runnerPoints(90, false)).toBe(3);
  });
  it("adds 3 for lasting the whole round", () => expect(runnerPoints(180, true)).toBe(6 + 3));
  it("treats negative time as 0", () => expect(runnerPoints(-5, false)).toBe(0));
});

describe("scoreRound", () => {
  it("scores a chaser win: catches, catch-all bonus, partial survival", () => {
    const s = scoreRound({
      winner: "chaser", chaserId: "c",
      runners: [{ id: "a", survivedSeconds: 65, caught: true }, { id: "b", survivedSeconds: 10, caught: true }],
    });
    expect(s.get("c")).toBe(2 + 3);
    expect(s.get("a")).toBe(2);
    expect(s.get("b")).toBe(0);
  });
  it("scores a runners win: survivors get the full-round bonus, caught runners do not", () => {
    const s = scoreRound({
      winner: "runners", chaserId: "c",
      runners: [{ id: "a", survivedSeconds: 90, caught: false }, { id: "b", survivedSeconds: 40, caught: true }],
    });
    expect(s.get("c")).toBe(1);
    expect(s.get("a")).toBe(3 + 3);
    expect(s.get("b")).toBe(1);
  });
  it("scores nothing when the chaser left", () => {
    expect(scoreRound({ winner: "none", chaserId: "c", runners: [{ id: "a", survivedSeconds: 60, caught: false }] }).size).toBe(0);
  });
});

describe("pickChaser", () => {
  it("covers every player before repeating, then starts a new cycle", () => {
    const ids = ["a", "b", "c", "d"];
    const chased = new Set<string>();
    const first = Array.from({ length: 4 }, () => pickChaser(ids, chased));
    expect(new Set(first).size).toBe(4);
    const second = Array.from({ length: 4 }, () => pickChaser(ids, chased));
    expect(new Set(second).size).toBe(4);
  });
  it("skips players who already went, even after others leave or join", () => {
    const chased = new Set<string>();
    const a = pickChaser(["a", "b", "c"], chased, () => 0);
    expect(a).toBe("a");
    expect(pickChaser(["a", "c", "d"], chased)).toBe("c");
    expect(pickChaser(["a", "c", "d"], chased)).toBe("d");
    expect(pickChaser(["a", "c", "d"], chased, () => 0)).toBe("a"); // cycle complete
  });
});
