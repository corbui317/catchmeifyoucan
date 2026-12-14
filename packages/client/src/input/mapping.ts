import type { ControlSettings } from "../settings/settings";
import { DEFAULT_BINDINGS, type Action, type Bindings, type PadAction } from "./bindings";
import { EMPTY_FRAME, type InputFrame } from "./types";

/** What the Controls tab changes; the constants below are the defaults at multiplier 1. */
export const DEFAULT_CONTROLS: ControlSettings = { mouseSens: 1, invertY: false, padLookSens: 1, deadzone: 0.15 };

/** Extra fixed pad buttons for some actions: LT (6) sprints and RT (7) dives while nothing is bound to them. */
export const PAD_EXTRAS: Partial<Record<PadAction, number>> = { sprint: 6, dive: 7 };

/** Radians of look per pixel of mouse movement. */
export const MOUSE_SENSITIVITY = 0.0025;
/** Radians per second of look at full right-stick deflection. */
export const STICK_LOOK_SPEED = 3;
export const STICK_DEADZONE = 0.15;

/** Raw keyboard + mouse state, as collected from DOM events. */
export interface KeyboardMouseState {
  /** Held keyboard codes, plus held mouse buttons as "Mouse0".."Mouse4" (only while the pointer is captured). */
  keys: ReadonlySet<string>;
  /** Accumulated mouse movement in pixels since the last read. */
  mouseDX: number;
  mouseDY: number;
}

/** Raw gamepad state, as a subset of the browser Gamepad shape. */
export interface GamepadState {
  axes: readonly number[];
  buttons: readonly { pressed: boolean }[];
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Radial deadzone with rescaling so output ramps smoothly from 0 at the edge of the deadzone. */
export function applyDeadzone(x: number, y: number, deadzone = STICK_DEADZONE): [number, number] {
  const len = Math.hypot(x, y);
  if (len < deadzone) return [0, 0];
  const scaled = Math.min(1, (len - deadzone) / (1 - deadzone));
  return [(x / len) * scaled, (y / len) * scaled];
}

export function keyboardMouseToFrame(s: KeyboardMouseState, c: ControlSettings = DEFAULT_CONTROLS, bindings: Bindings = DEFAULT_BINDINGS): InputFrame {
  const held = (a: Action) => bindings.keys[a].some((code) => code !== null && s.keys.has(code));
  const k = (a: Action) => (held(a) ? 1 : 0);
  let moveX = k("right") - k("left");
  let moveZ = k("back") - k("forward");
  const len = Math.hypot(moveX, moveZ);
  if (len > 1) {
    moveX /= len;
    moveZ /= len;
  }
  return {
    ...EMPTY_FRAME,
    moveX,
    moveZ,
    lookDX: s.mouseDX * MOUSE_SENSITIVITY * c.mouseSens,
    lookDY: s.mouseDY * MOUSE_SENSITIVITY * c.mouseSens * (c.invertY ? -1 : 1),
    sprint: held("sprint"),
    jump: held("jump"),
    dive: held("dive"),
    slide: held("slide"),
    use: held("use"),
    quickChat: held("quickChat"),
    interact: held("interact"),
    spectateCycle: (k("spectateNext") - k("spectatePrev")) as -1 | 0 | 1,
  };
}

/**
 * Standard-mapping gamepad (Xbox and PlayStation pads both report this layout in browsers):
 * left stick moves and right stick looks (fixed); every button action is rebindable, defaults in DEFAULT_BINDINGS.
 * `dt` is the time since the last read, used to turn stick deflection into a look delta.
 */
export function gamepadToFrame(g: GamepadState, dt: number, c: ControlSettings = DEFAULT_CONTROLS, bindings: Bindings = DEFAULT_BINDINGS): InputFrame {
  const axis = (i: number) => g.axes[i] ?? 0;
  const pressed = (i: number | null) => i !== null && g.buttons[i]?.pressed === true;
  const bound = new Set(Object.values(bindings.pad));
  // The triggers also sprint and dive, as before keybindings, as long as nothing is bound to them.
  const btn = (a: PadAction) => pressed(bindings.pad[a]) || (PAD_EXTRAS[a] !== undefined && !bound.has(PAD_EXTRAS[a]!) && pressed(PAD_EXTRAS[a]!));
  const [moveX, stickY] = applyDeadzone(axis(0), axis(1), c.deadzone);
  const [lookX, lookY] = applyDeadzone(axis(2), axis(3), c.deadzone);
  return {
    ...EMPTY_FRAME,
    moveX,
    moveZ: stickY,
    lookDX: lookX * STICK_LOOK_SPEED * c.padLookSens * dt,
    lookDY: lookY * STICK_LOOK_SPEED * c.padLookSens * dt * (c.invertY ? -1 : 1),
    sprint: btn("sprint"),
    jump: btn("jump"),
    dive: btn("dive"),
    slide: btn("slide"),
    use: btn("use"),
    quickChat: btn("quickChat"),
    interact: btn("interact"),
    spectateCycle: btn("spectateNext") ? 1 : btn("spectatePrev") ? -1 : 0,
  };
}

/** Combine frames from several devices into one. Movement is clamped; buttons are OR-ed. */
export function mergeFrames(frames: readonly Partial<InputFrame>[]): InputFrame {
  const out: InputFrame = { ...EMPTY_FRAME };
  for (const f of frames) {
    out.moveX += f.moveX ?? 0;
    out.moveZ += f.moveZ ?? 0;
    out.lookDX += f.lookDX ?? 0;
    out.lookDY += f.lookDY ?? 0;
    out.sprint ||= f.sprint ?? false;
    out.jump ||= f.jump ?? false;
    out.dive ||= f.dive ?? false;
    out.slide ||= f.slide ?? false;
    out.use ||= f.use ?? false;
    out.quickChat ||= f.quickChat ?? false;
    out.interact ||= f.interact ?? false;
    if (f.spectateCycle) out.spectateCycle = f.spectateCycle;
  }
  const len = Math.hypot(out.moveX, out.moveZ);
  if (len > 1) {
    out.moveX /= len;
    out.moveZ /= len;
  }
  out.moveX = clamp(out.moveX, -1, 1);
  out.moveZ = clamp(out.moveZ, -1, 1);
  return out;
}
