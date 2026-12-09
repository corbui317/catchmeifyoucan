import { describe, expect, it } from "vitest";
import { SpectateTracker, isSpectating, type SpectateCandidate } from "./spectate";

const run = (caught = false): SpectateCandidate => ({ role: "runner", caught });
const all = (m: Record<string, SpectateCandidate>) => Object.entries(m);

describe("isSpectating", () => {
  it("is true for caught runners and mid-round joiners during a round only", () => {
    expect(isSpectating("running", run(true))).toBe(true);
    expect(isSpectating("headstart", { role: "spectator", caught: false })).toBe(true);
    expect(isSpectating("running", run())).toBe(false);
    expect(isSpectating("ended", run(true))).toBe(false);
    expect(isSpectating("lobby", { role: "", caught: false })).toBe(false);
  });
});

describe("SpectateTracker", () => {
  const players = { me: run(true), chaser: { role: "chaser", caught: false }, a: run(), b: run(), c: run(true) };

  it("starts on the first remaining player, skipping self and caught players", () => {
    expect(new SpectateTracker().update(all(players), 0, "me")).toBe("chaser");
  });

  it("cycles forward and back on press, wrapping around", () => {
    const t = new SpectateTracker();
    t.update(all(players), 0, "me");
    expect(t.update(all(players), 1, "me")).toBe("a");
    t.update(all(players), 0, "me");
    expect(t.update(all(players), 1, "me")).toBe("b");
    t.update(all(players), 0, "me");
    expect(t.update(all(players), 1, "me")).toBe("chaser");
    t.update(all(players), 0, "me");
    expect(t.update(all(players), -1, "me")).toBe("b");
  });

  it("holding the button cycles only once", () => {
    const t = new SpectateTracker();
    t.update(all(players), 0, "me");
    t.update(all(players), 1, "me");
    expect(t.update(all(players), 1, "me")).toBe("a");
  });

  it("moves on when the watched player is caught or leaves", () => {
    const t = new SpectateTracker();
    t.update(all(players), 0, "me");
    t.update(all(players), 1, "me"); // a
    expect(t.update(all({ ...players, a: run(true) }), 0, "me")).toBe("chaser");
    expect(t.update(all({ me: players.me }), 0, "me")).toBeUndefined();
  });
});
