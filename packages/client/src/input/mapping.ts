import type { ControlSettings } from "../settings/settings";
import { EMPTY_FRAME, type InputFrame } from "./types";

/** What the Controls tab changes; the constants below are the defaults at multiplier 1. */
export const DEFAULT_CONTROLS: ControlSettings = { mouseSens: 1, invertY: false, padLookSens: 1, deadzone: 0.15 };

/** Radians of look per pixel of mouse movement. */
export const MOUSE_SENSITIVITY = 0.0025;
/** Radians per second of look at full right-stick deflection. */
export const STICK_LOOK_SPEED = 3;
export const STICK_DEADZONE = 0.15;

/** Raw keyboard + mouse state, as collected from DOM events. */
export interface KeyboardMouseState {
  keys: ReadonlySet<string>;
  /** Accumulated mouse movement in pixels since the last read. */
  mouseDX: number;
  mouseDY: number;
  /** Left mouse button is down while the pointer is captured. */
  useDown?: boolean;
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

export function keyboardMouseToFrame(s: KeyboardMouseState, c: ControlSettings = DEFAULT_CONTROLS): InputFrame {
  const k = (...codes: string[]) => (codes.some((c) => s.keys.has(c)) ? 1 : 0);
  let moveX = k("KeyD", "ArrowRight") - k("KeyA", "ArrowLeft");
  let moveZ = k("KeyS", "ArrowDown") - k("KeyW", "ArrowUp");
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
    sprint: k("ShiftLeft", "ShiftRight") === 1,
    jump: k("Space") === 1,
    dive: k("KeyE", "ControlLeft") === 1,
    slide: k("KeyC") === 1,
    use: s.useDown === true,
    quickChat: k("KeyV") === 1,
    interact: k("KeyF") === 1,
    spectateCycle: (k("KeyX") - k("KeyZ")) as -1 | 0 | 1,
  };
}

/**
 * Standard-mapping gamepad (Xbox and PlayStation pads both report this layout in browsers):
 * left stick move, right stick look, south button (A / Cross) jump, east (B / Circle) dive,
 * left stick click or L3 sprint, right stick click (R3) slide, right bumper (also next spectate target) use item, Y / Triangle quick-chat (or the lobby dashboard when standing at it), bumpers cycle spectate.
 * `dt` is the time since the last read, used to turn stick deflection into a look delta.
 */
export function gamepadToFrame(g: GamepadState, dt: number, c: ControlSettings = DEFAULT_CONTROLS): InputFrame {
  const axis = (i: number) => g.axes[i] ?? 0;
  const btn = (i: number) => g.buttons[i]?.pressed === true;
  const [moveX, stickY] = applyDeadzone(axis(0), axis(1), c.deadzone);
  const [lookX, lookY] = applyDeadzone(axis(2), axis(3), c.deadzone);
  return {
    ...EMPTY_FRAME,
    moveX,
    moveZ: stickY,
    lookDX: lookX * STICK_LOOK_SPEED * c.padLookSens * dt,
    lookDY: lookY * STICK_LOOK_SPEED * c.padLookSens * dt * (c.invertY ? -1 : 1),
    sprint: btn(10) || btn(6),
    jump: btn(0),
    dive: btn(1) || btn(7),
    slide: btn(11),
    use: btn(5),
    quickChat: btn(3),
    interact: btn(3),
    spectateCycle: btn(5) ? 1 : btn(4) ? -1 : 0,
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
