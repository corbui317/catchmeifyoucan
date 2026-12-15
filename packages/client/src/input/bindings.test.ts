import { describe, expect, it } from "vitest";
import { actionLabel, bindKey, bindPad, clearKey, DEFAULT_BINDINGS, keyLabel, normalizeBindings, padLabel, resetBindings } from "./bindings";

describe("toggle lobby panel", () => {
  it("defaults to L with no pad button", () => {
    expect(DEFAULT_BINDINGS.keys.toggleLobby).toEqual(["KeyL", null]);
    expect("toggleLobby" in DEFAULT_BINDINGS.pad).toBe(false);
  });
  it("can be rebound but not to a mouse button", () => {
    expect(bindKey(DEFAULT_BINDINGS, "toggleLobby", 0, "KeyP").keys.toggleLobby[0]).toBe("KeyP");
    expect(bindKey(DEFAULT_BINDINGS, "toggleLobby", 0, "Mouse1")).toBe(DEFAULT_BINDINGS);
  });
  it("swaps with the action already using the key", () => {
    const b = bindKey(DEFAULT_BINDINGS, "toggleLobby", 0, "KeyV"); // V was quick chat
    expect(b.keys.toggleLobby[0]).toBe("KeyV");
    expect(b.keys.quickChat[0]).toBe("KeyL");
  });
});

describe("bindings", () => {
  it("binds a key to a slot without touching the other slot", () => {
    const b = bindKey(DEFAULT_BINDINGS, "dive", 1, "KeyQ");
    expect(b.keys.dive).toEqual(["KeyE", "KeyQ"]);
    expect(DEFAULT_BINDINGS.keys.dive).toEqual(["KeyE", "ControlLeft"]); // input untouched
  });
  it("binds mouse buttons, including the side buttons", () => {
    expect(bindKey(DEFAULT_BINDINGS, "slide", 1, "Mouse4").keys.slide[1]).toBe("Mouse4");
  });
  it("swaps with the action already using the input", () => {
    const b = bindKey(DEFAULT_BINDINGS, "jump", 0, "KeyC"); // C was slide
    expect(b.keys.jump[0]).toBe("KeyC");
    expect(b.keys.slide[0]).toBe("Space");
  });
  it("swaps the two slots of one action", () => {
    const b = bindKey(DEFAULT_BINDINGS, "dive", 1, "KeyE");
    expect(b.keys.dive).toEqual(["ControlLeft", "KeyE"]);
  });
  it("never puts a mouse button on a menu action, and does not move it there by swapping", () => {
    expect(bindKey(DEFAULT_BINDINGS, "chat", 0, "Mouse1")).toBe(DEFAULT_BINDINGS);
    const b = bindKey(DEFAULT_BINDINGS, "chat", 0, "Mouse0"); // refused outright
    expect(b).toBe(DEFAULT_BINDINGS);
    const c = bindKey(DEFAULT_BINDINGS, "jump", 0, "Enter"); // chat loses Enter, gets Space
    expect(c.keys.chat[0]).toBe("Space");
    const d = bindKey(DEFAULT_BINDINGS, "use", 0, "Enter"); // use's old Mouse0 can't go to chat
    expect(d.keys.chat[0]).toBeNull();
  });
  it("refuses Esc", () => {
    expect(bindKey(DEFAULT_BINDINGS, "jump", 0, "Escape")).toBe(DEFAULT_BINDINGS);
  });
  it("rebinds gamepad buttons and swaps on conflict", () => {
    const b = bindPad(DEFAULT_BINDINGS, "jump", 1); // B was dive
    expect(b.pad.jump).toBe(1);
    expect(b.pad.dive).toBe(0);
  });
  it("moves only the clashing action off a shared default pad button", () => {
    // Interact to RB: use item (RB) must move, spectate next may stay on RB; use can't share Y with quick chat.
    const b = bindPad(DEFAULT_BINDINGS, "interact", 5);
    expect(b.pad.interact).toBe(5);
    expect(b.pad.spectateNext).toBe(5);
    expect(b.pad.quickChat).toBe(3);
    expect(b.pad.use).toBeNull();
    // Jump to Y: quick chat and interact both clash with jump and move to A together (they may share).
    const j = bindPad(DEFAULT_BINDINGS, "jump", 3);
    expect([j.pad.jump, j.pad.quickChat, j.pad.interact]).toEqual([3, 0, 0]);
    // Use item to LB: spectate previous can share it, so nothing moves.
    const u = bindPad(DEFAULT_BINDINGS, "use", 4);
    expect(u.pad).toEqual({ ...DEFAULT_BINDINGS.pad, use: 4 });
  });
  it("swaps a plain pad conflict as before", () => {
    const b = bindPad(DEFAULT_BINDINGS, "slide", 10); // L3 was sprint
    expect(b.pad.sprint).toBe(11);
    expect(b.pad.slide).toBe(10);
  });
  it("clears a slot and resets to defaults", () => {
    expect(clearKey(DEFAULT_BINDINGS, "jump", 0).keys.jump[0]).toBeNull();
    expect(resetBindings()).toEqual(DEFAULT_BINDINGS);
  });
  it("labels keys, mouse buttons and pad buttons", () => {
    expect(keyLabel("KeyW")).toBe("W");
    expect(keyLabel("Space")).toBe("Space");
    expect(keyLabel("Mouse0")).toBe("Left click");
    expect(padLabel(0)).toBe("A");
    expect(padLabel(9)).toBe("Start");
  });
  it("labels an action for the last-used device", () => {
    const b = bindKey(DEFAULT_BINDINGS, "interact", 0, "KeyG");
    expect(actionLabel(b, "interact", "keyboard")).toBe("G");
    expect(actionLabel(b, "interact", "pad")).toBe("Y");
    expect(actionLabel(clearKey(b, "interact", 0), "interact")).toBe("unbound");
    expect(actionLabel(b, "forward", "pad")).toBe("W"); // not a pad action: falls back to the key
  });
  it("normalizes junk and keeps valid saved bindings", () => {
    expect(normalizeBindings(null)).toEqual(DEFAULT_BINDINGS);
    const n = normalizeBindings({ keys: { jump: ["KeyJ", null], dive: ["Escape", "KeyQ"], chat: ["Mouse0", null] }, pad: { jump: 3, dive: "x" } });
    expect(n.keys.jump).toEqual(["KeyJ", null]);
    expect(n.keys.dive).toEqual(DEFAULT_BINDINGS.keys.dive);
    expect(n.keys.chat).toEqual(DEFAULT_BINDINGS.keys.chat);
    expect(n.pad.jump).toBe(3);
    expect(n.pad.dive).toBe(DEFAULT_BINDINGS.pad.dive);
  });
});
