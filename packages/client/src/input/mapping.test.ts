import { describe, expect, it } from "vitest";
import { applyDeadzone, gamepadToFrame, keyboardMouseToFrame, mergeFrames, MOUSE_SENSITIVITY } from "./mapping";
import { EMPTY_FRAME } from "./types";
import { bindKey, bindPad, DEFAULT_BINDINGS } from "./bindings";

const keys = (...k: string[]) => ({ keys: new Set(k), mouseDX: 0, mouseDY: 0 });
const pad = (axes: number[] = [0, 0, 0, 0], pressed: number[] = []) => ({
  axes,
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i) })),
});

describe("keyboard and mouse", () => {
  it("maps WASD to movement", () => {
    expect(keyboardMouseToFrame(keys("KeyW"))).toMatchObject({ moveX: 0, moveZ: -1 });
    expect(keyboardMouseToFrame(keys("KeyD"))).toMatchObject({ moveX: 1, moveZ: 0 });
  });
  it("cancels opposing keys and normalizes diagonals", () => {
    expect(keyboardMouseToFrame(keys("KeyA", "KeyD")).moveX).toBe(0);
    const f = keyboardMouseToFrame(keys("KeyW", "KeyD"));
    expect(Math.hypot(f.moveX, f.moveZ)).toBeCloseTo(1);
  });
  it("maps action keys and mouse look", () => {
    const f = keyboardMouseToFrame({ ...keys("ShiftLeft", "Space", "KeyE", "KeyC", "KeyV", "KeyF", "KeyX"), mouseDX: 100, mouseDY: -40 });
    expect(f).toMatchObject({ sprint: true, jump: true, dive: true, slide: true, quickChat: true, interact: true, spectateCycle: 1 });
    expect(f.lookDX).toBeCloseTo(100 * MOUSE_SENSITIVITY);
    expect(f.lookDY).toBeCloseTo(-40 * MOUSE_SENSITIVITY);
  });
});

describe("using an item", () => {
  it("uses the left mouse button on keyboard and mouse, and the right bumper on a gamepad", () => {
    expect(keyboardMouseToFrame(keys()).use).toBe(false);
    expect(keyboardMouseToFrame(keys("Mouse0")).use).toBe(true);
    expect(gamepadToFrame(pad(), 0.016).use).toBe(false);
    expect(gamepadToFrame(pad([0, 0, 0, 0], [5]), 0.016).use).toBe(true);
    expect(mergeFrames([{ use: false }, { use: true }]).use).toBe(true);
  });
});

describe("gamepad", () => {
  it("applies a deadzone to stick drift", () => {
    expect(applyDeadzone(0.1, 0.05)).toEqual([0, 0]);
    expect(gamepadToFrame(pad([0.1, 0.1, 0.05, 0]), 0.016)).toMatchObject({ moveX: 0, moveZ: 0, lookDX: 0 });
  });
  it("maps sticks to move and look", () => {
    const f = gamepadToFrame(pad([1, 0, 0, 1]), 0.5);
    expect(f.moveX).toBeCloseTo(1);
    expect(f.lookDY).toBeGreaterThan(0);
  });
  it("maps buttons the same for Xbox and PlayStation (standard layout)", () => {
    expect(gamepadToFrame(pad(undefined, [0, 1, 10, 11, 3, 4]), 0.016)).toMatchObject({
      jump: true, dive: true, sprint: true, slide: true, quickChat: true, interact: true, spectateCycle: -1,
    });
  });
  it("tolerates a missing axis or button", () => {
    expect(gamepadToFrame({ axes: [], buttons: [] }, 0.016)).toEqual(EMPTY_FRAME);
  });
});

describe("controls settings", () => {
  const base = { mouseSens: 1, invertY: false, padLookSens: 1, deadzone: 0.15 };
  const mouse = { keys: new Set<string>(), mouseDX: 100, mouseDY: 40 };
  it("scales mouse look by sensitivity", () => {
    const one = keyboardMouseToFrame(mouse, base);
    const two = keyboardMouseToFrame(mouse, { ...base, mouseSens: 2 });
    expect(two.lookDX).toBeCloseTo(one.lookDX * 2);
    expect(two.lookDY).toBeCloseTo(one.lookDY * 2);
  });
  it("invert Y flips only vertical look, for mouse and stick", () => {
    const f = keyboardMouseToFrame(mouse, { ...base, invertY: true });
    expect(f.lookDY).toBeLessThan(0);
    expect(f.lookDX).toBeGreaterThan(0);
    const g = gamepadToFrame(pad([0, 0, 1, 1]), 0.1, { ...base, invertY: true });
    expect(g.lookDY).toBeLessThan(0);
    expect(g.lookDX).toBeGreaterThan(0);
  });
  it("scales stick look speed", () => {
    const a = gamepadToFrame(pad([0, 0, 1, 0]), 0.1, base);
    const b = gamepadToFrame(pad([0, 0, 1, 0]), 0.1, { ...base, padLookSens: 0.5 });
    expect(b.lookDX).toBeCloseTo(a.lookDX / 2);
  });
  it("uses the deadzone for both sticks", () => {
    const inside = pad([0.3, 0, 0.3, 0]);
    expect(gamepadToFrame(inside, 0.1, { ...base, deadzone: 0.4 })).toMatchObject({ moveX: 0, lookDX: 0 });
    const f = gamepadToFrame(inside, 0.1, { ...base, deadzone: 0.1 });
    expect(f.moveX).toBeGreaterThan(0);
    expect(f.lookDX).toBeGreaterThan(0);
  });
});

describe("custom bindings", () => {
  const defaults = { mouseSens: 1, invertY: false, padLookSens: 1, deadzone: 0.15 };
  it("reads either slot of a rebound action and stops reading the old key", () => {
    const b = bindKey(bindKey(DEFAULT_BINDINGS, "jump", 0, "KeyJ"), "jump", 1, "Mouse3");
    expect(keyboardMouseToFrame(keys("KeyJ"), defaults, b).jump).toBe(true);
    expect(keyboardMouseToFrame(keys("Mouse3"), defaults, b).jump).toBe(true);
    expect(keyboardMouseToFrame(keys("Space"), defaults, b).jump).toBe(false);
  });
  it("moves with rebound movement keys, both slots", () => {
    const b = bindKey(DEFAULT_BINDINGS, "forward", 0, "KeyI");
    expect(keyboardMouseToFrame(keys("KeyI"), defaults, b).moveZ).toBe(-1);
    expect(keyboardMouseToFrame(keys("ArrowUp"), defaults, b).moveZ).toBe(-1);
  });
  it("triggers sprint and dive unless something is bound to them", () => {
    expect(gamepadToFrame(pad(undefined, [6, 7]), 0.016)).toMatchObject({ sprint: true, dive: true });
    const b = bindPad(DEFAULT_BINDINGS, "jump", 7);
    expect(gamepadToFrame(pad(undefined, [7]), 0.016, defaults, b)).toMatchObject({ jump: true, dive: false });
  });
  it("rebinds gamepad buttons", () => {
    const b = bindPad(DEFAULT_BINDINGS, "jump", 2);
    expect(gamepadToFrame(pad(undefined, [2]), 0.016, defaults, b).jump).toBe(true);
    expect(gamepadToFrame(pad(undefined, [0]), 0.016, defaults, b).jump).toBe(false);
  });
});

describe("mergeFrames", () => {
  it("clamps combined movement and ORs buttons", () => {
    const f = mergeFrames([{ moveX: 1, jump: true }, { moveX: 1, moveZ: 1, dive: true }]);
    expect(Math.hypot(f.moveX, f.moveZ)).toBeCloseTo(1);
    expect(f).toMatchObject({ jump: true, dive: true });
  });
  it("returns an empty frame with no sources", () => {
    expect(mergeFrames([])).toEqual(EMPTY_FRAME);
  });
});
