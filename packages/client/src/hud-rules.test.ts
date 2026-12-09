import { describe, expect, it } from "vitest";
import { controlsHint, showCharacter, showMinimap, showStamina, worldToMinimap } from "./hud-rules";

describe("hud rules", () => {
  it("minimap is chaser-only and only during a round", () => {
    expect(showMinimap("chaser", "running")).toBe(true);
    expect(showMinimap("chaser", "headstart")).toBe(true);
    expect(showMinimap("runner", "running")).toBe(false);
    expect(showMinimap("spectator", "running")).toBe(false);
    expect(showMinimap("chaser", "ended")).toBe(false);
    expect(showMinimap("chaser", "lobby")).toBe(false);
  });
  it("stamina shows for movers, not spectators", () => {
    expect(showStamina("runner", "running")).toBe(true);
    expect(showStamina("chaser", "running")).toBe(true);
    expect(showStamina("spectator", "running")).toBe(false);
    expect(showStamina("runner", "ended")).toBe(false);
  });
  it("hides mid-round joiners during a round only", () => {
    expect(showCharacter("spectator", "running")).toBe(false);
    expect(showCharacter("spectator", "headstart")).toBe(false);
    expect(showCharacter("spectator", "ended")).toBe(true);
    expect(showCharacter("runner", "running")).toBe(true);
    expect(showCharacter("chaser", "running")).toBe(true);
    expect(showCharacter("", "lobby")).toBe(true);
  });
  it("asks to capture the mouse until it is captured", () => {
    expect(controlsHint(false)).toMatch(/Click to capture mouse/);
    expect(controlsHint(true)).not.toMatch(/Click/);
  });
  it("projects world to minimap pixels", () => {
    expect(worldToMinimap(0, 0, 30, 200)).toEqual({ px: 100, py: 100 });
    expect(worldToMinimap(30, -30, 30, 200)).toEqual({ px: 200, py: 0 });
  });
});
