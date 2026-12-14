import { describe, expect, it } from "vitest";
import { bindKey, bindPad, DEFAULT_BINDINGS } from "./input/bindings";
import { ITEM_LABELS, itemSlot, showCrosshair, padCountdown, powerUpRing, POWER_UP_LABELS, controlsHint, interactHint, spectateHint, showCharacter, showCompass, showStamina, staminaRing, compassMark, cardinalMark, compassIcons } from "./hud-rules";

describe("hud rules", () => {
  it("compass is chaser-only and only during a round", () => {
    expect(showCompass("chaser", "running")).toBe(true);
    expect(showCompass("chaser", "headstart")).toBe(true);
    expect(showCompass("runner", "running")).toBe(false);
    expect(showCompass("spectator", "running")).toBe(false);
    expect(showCompass("chaser", "ended")).toBe(false);
    expect(showCompass("chaser", "lobby")).toBe(false);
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
  it("hints show the bound key, or the pad button when the last input was a pad", () => {
    const b = bindKey(bindPad(DEFAULT_BINDINGS, "jump", 2), "jump", 0, "KeyJ");
    expect(controlsHint(true, b)).toMatch(/J jump/);
    expect(controlsHint(true, b, "pad")).toMatch(/X jump/);
    expect(controlsHint(true, DEFAULT_BINDINGS)).toMatch(/W A S D move.*Space jump/);
    expect(interactHint(bindKey(DEFAULT_BINDINGS, "interact", 0, "KeyG"))).toBe("G");
    expect(interactHint(DEFAULT_BINDINGS, "pad")).toBe("Y");
  });
  it("spectate hint shows the bound keys, or the bumpers on a pad", () => {
    expect(spectateHint(bindKey(DEFAULT_BINDINGS, "spectatePrev", 0, "KeyQ"))).toBe("Q / X: switch player");
    expect(spectateHint(DEFAULT_BINDINGS, "pad")).toBe("LB / RB: switch player");
  });
  it("projects runner bearing to the bar", () => {
    const o = { x: 0, z: 0 };
    // yaw 0 faces north (-z)
    expect(compassMark(0, o, { x: 0, z: -10 })).toEqual({ t: 0.5, pinned: false });
    expect(compassMark(0, o, { x: 10, z: -10 }).t).toBeCloseTo(0.75);
    expect(compassMark(0, o, { x: -10, z: -10 }).t).toBeCloseTo(0.25);
    // turning the camera right (yaw decreases) brings east to center
    expect(compassMark(-Math.PI / 2, o, { x: 10, z: 0 }).t).toBeCloseTo(0.5);
  });

  it("pins out-of-span runners to the nearer end", () => {
    const o = { x: 0, z: 0 };
    expect(compassMark(0, o, { x: 10, z: 1 })).toEqual({ t: 1, pinned: true });
    expect(compassMark(0, o, { x: -10, z: 1 })).toEqual({ t: 0, pinned: true });
    expect(compassMark(0, o, { x: 1, z: 10 }).pinned).toBe(true);
  });

  it("places cardinal ticks and hides those out of span", () => {
    expect(cardinalMark(0, 0)).toBeCloseTo(0.5); // N
    expect(cardinalMark(0, Math.PI / 2)).toBeCloseTo(1); // E at the edge
    expect(cardinalMark(0, Math.PI)).toBeNull(); // S behind
  });

  it("shows icons for free runners to the chaser only", () => {
    const runners = [
      { role: "runner", caught: false, color: "#f00", x: 0, z: -5 },
      { role: "runner", caught: true, color: "#0f0", x: 0, z: -6 },
      { role: "chaser", caught: false, color: "#00f", x: 0, z: -7 },
    ];
    const o = { x: 0, z: 0 };
    expect(compassIcons("chaser", "running", 0, o, runners)).toEqual([{ t: 0.5, pinned: false, color: "#f00" }]);
    expect(compassIcons("runner", "running", 0, o, runners)).toEqual([]);
    expect(compassIcons("spectator", "running", 0, o, runners)).toEqual([]);
    expect(compassIcons("chaser", "lobby", 0, o, runners)).toEqual([]);
  });
});

describe("stamina ring", () => {
  it("is hidden when full, caught, or not in play", () => {
    expect(staminaRing("runner", "running", false, 1).visible).toBe(false);
    expect(staminaRing("runner", "running", true, 0.5).visible).toBe(false);
    expect(staminaRing("spectator", "running", false, 0.5).visible).toBe(false);
    expect(staminaRing("runner", "lobby", false, 0.5).visible).toBe(false);
  });
  it("shows the green fraction for runner and chaser", () => {
    expect(staminaRing("runner", "running", false, 0.25)).toEqual({ visible: true, fraction: 0.25 });
    expect(staminaRing("chaser", "headstart", false, 0)).toEqual({ visible: true, fraction: 0 });
    expect(staminaRing("runner", "running", false, -1).fraction).toBe(0);
  });
});

describe("power-up HUD", () => {
  it("shows the active power-up with the share of its time left, to a player in play only", () => {
    const ring = powerUpRing("runner", "running", false, "doubleJump", 2.5);
    expect(ring).toEqual({ visible: true, fraction: 0.25, type: "doubleJump" });
    expect(powerUpRing("runner", "running", false, "", 0).visible).toBe(false);
    expect(powerUpRing("runner", "running", true, "doubleJump", 5).visible).toBe(false);
    expect(powerUpRing("spectator", "running", false, "doubleJump", 5).visible).toBe(false);
    // The lobby room and end screen have practice pickups, so the HUD shows there.
    expect(powerUpRing("runner", "ended", false, "doubleJump", 5).visible).toBe(true);
    expect(powerUpRing("runner", "running", false, "doubleJump", 99).fraction).toBe(1);
  });
  it("has an icon label for every power-up type", () => {
    expect(POWER_UP_LABELS.doubleJump).toBeTruthy();
  });
  it("a pad's countdown ring fills as it nears refill, and only shows while empty", () => {
    expect(padCountdown({ full: true, refillLeft: 0 })).toEqual({ visible: false, fraction: 1 });
    expect(padCountdown({ full: false, refillLeft: 30 })).toEqual({ visible: true, fraction: 0 });
    expect(padCountdown({ full: false, refillLeft: 7.5 })).toEqual({ visible: true, fraction: 0.75 });
  });
  it("shows the item slot to movers in a round, empty or full, and hides it once caught", () => {
    expect(itemSlot("runner", "running", false, "")).toEqual({ visible: true, item: "" });
    expect(itemSlot("chaser", "headstart", false, "pistol")).toEqual({ visible: true, item: "pistol" });
    expect(itemSlot("runner", "running", true, "pistol").visible).toBe(false);
    expect(itemSlot("spectator", "running", false, "").visible).toBe(false);
    expect(itemSlot("runner", "lobby", false, "").visible).toBe(true);
    expect(itemSlot("runner", "ended", false, "").visible).toBe(true);
  });
  it("shows the crosshair only while holding an aimed item", () => {
    expect(showCrosshair("runner", "running", false, "pistol")).toBe(true);
    expect(showCrosshair("chaser", "running", false, "pistol")).toBe(true);
    expect(showCrosshair("runner", "running", false, "grapple")).toBe(true);
    expect(showCrosshair("runner", "running", false, "")).toBe(false);
    expect(showCrosshair("runner", "running", false, "somethingElse")).toBe(false);
    expect(showCrosshair("runner", "running", true, "pistol")).toBe(false);
    expect(showCrosshair("spectator", "running", false, "pistol")).toBe(false);
    expect(showCrosshair("runner", "ended", false, "pistol")).toBe(true);
  });
  it("shows the smoke bomb in the slot but gives it no crosshair", () => {
    expect(ITEM_LABELS.smoke).toBeTruthy();
    expect(showCrosshair("runner", "running", false, "smoke")).toBe(false);
  });
  it("drops a runner inside smoke off the chaser's compass until they leave", () => {
    const o = { x: 0, z: 0 };
    const smokes = [{ x: 0, y: 0, z: -10 }];
    const runners = [
      { role: "runner", caught: false, color: "#f00", x: 0, z: -9, y: 0 },
      { role: "runner", caught: false, color: "#0f0", x: 8, z: -9, y: 0 },
    ];
    expect(compassIcons("chaser", "running", 0, o, runners, smokes).map((i) => i.color)).toEqual(["#0f0"]);
    expect(compassIcons("chaser", "running", 0, o, runners, []).map((i) => i.color)).toEqual(["#f00", "#0f0"]);
  });
});
