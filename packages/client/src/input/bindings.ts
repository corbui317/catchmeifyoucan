/** Rebindable input: actions are data, and the device mapping reads them. Pure: no DOM. */

export const ACTIONS = [
  "forward", "back", "left", "right", "sprint", "jump", "dive", "slide", "use",
  "quickChat", "interact", "spectatePrev", "spectateNext", "chat", "settings", "toggleLobby",
] as const;
export type Action = (typeof ACTIONS)[number];

export const ACTION_LABELS: Record<Action, string> = {
  forward: "Move forward", back: "Move back", left: "Move left", right: "Move right",
  sprint: "Sprint", jump: "Jump", dive: "Dive", slide: "Slide", use: "Use item",
  quickChat: "Quick chat", interact: "Interact", spectatePrev: "Spectate previous",
  spectateNext: "Spectate next", chat: "Open chat", settings: "Open settings", toggleLobby: "Toggle lobby panel",
};

/** Actions the gamepad can bind (sticks stay fixed: left moves, right looks). */
export const PAD_ACTIONS = [
  "sprint", "jump", "dive", "slide", "use", "quickChat", "interact", "spectatePrev", "spectateNext", "settings",
] as const satisfies readonly Action[];
export type PadAction = (typeof PAD_ACTIONS)[number];
export const isPadAction = (a: Action): a is PadAction => (PAD_ACTIONS as readonly Action[]).includes(a);

/** Keyboard codes ("KeyW") or mouse buttons ("Mouse0" left, 1 middle, 2 right, 3 / 4 side). null = empty slot. */
export type KeySlot = string | null;
export type KeySlots = [KeySlot, KeySlot];

export interface Bindings {
  keys: Record<Action, KeySlots>;
  /** Standard-mapping gamepad button index, one per action. */
  pad: Record<PadAction, number | null>;
}

export const DEFAULT_BINDINGS: Bindings = {
  keys: {
    forward: ["KeyW", "ArrowUp"], back: ["KeyS", "ArrowDown"], left: ["KeyA", "ArrowLeft"], right: ["KeyD", "ArrowRight"],
    sprint: ["ShiftLeft", "ShiftRight"], jump: ["Space", null], dive: ["KeyE", "ControlLeft"], slide: ["KeyC", null],
    use: ["Mouse0", null], quickChat: ["KeyV", null], interact: ["KeyF", null],
    spectatePrev: ["KeyZ", null], spectateNext: ["KeyX", null], chat: ["Enter", null], settings: [null, null], toggleLobby: ["KeyL", null],
  },
  pad: { sprint: 10, jump: 0, dive: 1, slide: 11, use: 5, quickChat: 3, interact: 3, spectatePrev: 4, spectateNext: 5, settings: 9 },
};

export const RESERVED_KEY = "Escape";
/** Menu actions only listen to the keyboard, so a mouse button makes no sense for them. */
const KEYBOARD_ONLY: readonly Action[] = ["chat", "settings", "toggleLobby"];
export const canBindInput = (action: Action, code: string) =>
  code !== RESERVED_KEY && code.length > 0 && !(KEYBOARD_ONLY.includes(action) && isMouseCode(code));
export const isMouseCode = (code: string) => /^Mouse[0-4]$/.test(code);

export const cloneBindings = (b: Bindings): Bindings => ({
  keys: Object.fromEntries(ACTIONS.map((a) => [a, [...b.keys[a]]])) as unknown as Bindings["keys"],
  pad: { ...b.pad },
});

/** Anything (saved JSON) to valid bindings: bad entries fall back to the default for that action. */
export function normalizeBindings(raw: unknown): Bindings {
  const out = cloneBindings(DEFAULT_BINDINGS);
  if (typeof raw !== "object" || raw === null) return out;
  const r = raw as { keys?: Record<string, unknown>; pad?: Record<string, unknown> };
  for (const a of ACTIONS) {
    const slots = r.keys?.[a];
    if (!Array.isArray(slots)) continue;
    const ok = (v: unknown): v is KeySlot => v === null || (typeof v === "string" && v.length <= 32 && canBindInput(a, v));
    if (ok(slots[0]) && ok(slots[1])) out.keys[a] = [slots[0], slots[1]];
  }
  for (const a of PAD_ACTIONS) {
    const v = r.pad?.[a];
    if (v === null || (typeof v === "number" && Number.isInteger(v) && v >= 0 && v < 32)) out.pad[a] = v;
  }
  return out;
}

/** Bind a keyboard / mouse input to one slot. An input another action already uses swaps places with this slot's old one. Esc is refused. */
export function bindKey(b: Bindings, action: Action, slot: 0 | 1, code: string): Bindings {
  if (!canBindInput(action, code)) return b;
  const next = cloneBindings(b);
  const old = next.keys[action][slot];
  for (const other of ACTIONS) {
    for (const s of [0, 1] as const) {
      if (other === action && s === slot) continue;
      if (next.keys[other][s] !== code) continue;
      if (other === action) {
        next.keys[other][s] = old; // same action, other slot: swap the two slots
      } else if (old === null || canBindInput(other, old)) {
        next.keys[other][s] = old;
      } else {
        next.keys[other][s] = null;
      }
    }
  }
  next.keys[action][slot] = code;
  return next;
}

const SPECTATE: readonly PadAction[] = ["spectatePrev", "spectateNext"];
/**
 * Can two pad actions sit on one button? Only when they never apply at the same time: switching who you watch
 * only happens while watching (no play then), and quick chat is off next to the dashboard, where interact works.
 * That is why the defaults share Y (quick chat + interact) and RB (use item + spectate next).
 */
export function padCanShare(a: PadAction, b: PadAction): boolean {
  if (a === b || a === "settings" || b === "settings") return false;
  if (SPECTATE.includes(a) !== SPECTATE.includes(b)) return true;
  return (a === "quickChat" && b === "interact") || (a === "interact" && b === "quickChat");
}

/**
 * Bind a gamepad button. An action already using it that can't share takes this action's old button, unless
 * that would clash there too; then it is left unbound. Actions allowed to share a button keep it.
 */
export function bindPad(b: Bindings, action: PadAction, button: number): Bindings {
  const next = cloneBindings(b);
  const old = next.pad[action];
  next.pad[action] = button;
  for (const other of PAD_ACTIONS) {
    if (other === action || next.pad[other] !== button || padCanShare(action, other)) continue;
    const fits = old !== null && PAD_ACTIONS.every((a) => a === other || next.pad[a] !== old || padCanShare(a, other));
    next.pad[other] = fits ? old : null;
  }
  return next;
}

export const clearKey = (b: Bindings, action: Action, slot: 0 | 1): Bindings => {
  const next = cloneBindings(b);
  next.keys[action][slot] = null;
  return next;
};

export const resetBindings = (): Bindings => cloneBindings(DEFAULT_BINDINGS);

const KEY_NAMES: Record<string, string> = {
  Space: "Space", ShiftLeft: "Left Shift", ShiftRight: "Right Shift", ControlLeft: "Left Ctrl", ControlRight: "Right Ctrl",
  AltLeft: "Left Alt", AltRight: "Right Alt", Enter: "Enter", Tab: "Tab", Backspace: "Backspace", Backquote: "`",
  ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→", Minus: "-", Equal: "=", Comma: ",", Period: ".",
  Slash: "/", Semicolon: ";", Quote: "'", BracketLeft: "[", BracketRight: "]", Backslash: "\\",
  Mouse0: "Left click", Mouse1: "Middle click", Mouse2: "Right click", Mouse3: "Mouse back", Mouse4: "Mouse forward",
};
/** Short readable name for a keyboard / mouse input. */
export function keyLabel(code: string): string {
  if (KEY_NAMES[code]) return KEY_NAMES[code]!;
  return code.replace(/^Key/, "").replace(/^Digit/, "").replace(/^Numpad/, "Num ");
}

const PAD_NAMES = ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "Back", "Start", "L3", "R3", "D-pad up", "D-pad down", "D-pad left", "D-pad right", "Home"];
/** Name of a standard-mapping gamepad button (Xbox names; PlayStation pads use the same positions). */
export const padLabel = (button: number): string => PAD_NAMES[button] ?? `Button ${button}`;

export type Device = "keyboard" | "pad";

/** What to show in a hint for an action: the first bound key, or the pad button when the last input was a pad. */
export function actionLabel(b: Bindings, action: Action, device: Device = "keyboard"): string {
  if (device === "pad" && isPadAction(action)) {
    const p = b.pad[action];
    return p === null ? "unbound" : padLabel(p);
  }
  const code = b.keys[action].find((c) => c !== null);
  return code ? keyLabel(code) : "unbound";
}

/** Does this keyboard code trigger the action? */
export const keyMatches = (b: Bindings, action: Action, code: string) => b.keys[action].includes(code);

let active: Bindings = DEFAULT_BINDINGS;
let lastDevice: Device = "keyboard";
/** The bindings in force right now; the settings menu replaces them on every change. */
export const getBindings = (): Bindings => active;
export const setBindings = (b: Bindings) => {
  active = b;
};
export const getLastDevice = (): Device => lastDevice;
export const noteDevice = (d: Device) => {
  lastDevice = d;
};
