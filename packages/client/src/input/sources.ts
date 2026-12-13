import type { ControlSettings } from "../settings/settings";
import { DEFAULT_CONTROLS, gamepadToFrame, keyboardMouseToFrame } from "./mapping";
import type { InputFrame, InputSource } from "./types";

/** Keyboard plus mouse look. Mouse look only counts while the pointer is locked to `lockTarget`. */
export class KeyboardMouseSource implements InputSource {
  private keys = new Set<string>();
  private mouseDX = 0;
  private mouseDY = 0;
  private useDown = false;
  private off: (() => void)[] = [];

  /** Read on every poll, so a settings change applies at once. */
  controls: () => ControlSettings = () => DEFAULT_CONTROLS;

  constructor(private lockTarget: HTMLElement) {
    const on = <K extends keyof WindowEventMap>(t: Window, type: K, fn: (e: WindowEventMap[K]) => void) => {
      t.addEventListener(type, fn);
      this.off.push(() => t.removeEventListener(type, fn));
    };
    const typing = (e: KeyboardEvent) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
    on(window, "keydown", (e) => {
      if (typing(e)) return;
      this.keys.add(e.code);
      if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
    });
    on(window, "keyup", (e) => this.keys.delete(e.code));
    on(window, "blur", () => {
      this.keys.clear();
      this.useDown = false;
    });
    on(window, "mousedown", (e) => {
      if (e.button === 0 && document.pointerLockElement === this.lockTarget) this.useDown = true;
    });
    on(window, "mouseup", (e) => {
      if (e.button === 0) this.useDown = false;
    });
    on(window, "mousemove", (e) => {
      if (document.pointerLockElement !== this.lockTarget) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
    });
    const click = () => {
      if (document.pointerLockElement !== this.lockTarget) void this.lockTarget.requestPointerLock?.();
    };
    lockTarget.addEventListener("click", click);
    this.off.push(() => lockTarget.removeEventListener("click", click));
  }

  poll(): InputFrame {
    if (document.pointerLockElement !== this.lockTarget) this.useDown = false; // lock lost mid-hold: don't stay stuck firing
    const frame = keyboardMouseToFrame({ keys: this.keys, mouseDX: this.mouseDX, mouseDY: this.mouseDY, useDown: this.useDown }, this.controls());
    this.mouseDX = 0;
    this.mouseDY = 0;
    return frame;
  }

  dispose() {
    this.off.forEach((f) => f());
  }
}

/** First connected standard-mapping gamepad (Xbox or PlayStation). No configuration needed. */
export class GamepadSource implements InputSource {
  controls: () => ControlSettings = () => DEFAULT_CONTROLS;
  private last = performance.now();

  poll(): InputFrame | Partial<InputFrame> {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const pad = Array.from(navigator.getGamepads?.() ?? []).find((g) => g?.connected);
    return pad ? gamepadToFrame(pad, dt, this.controls()) : {};
  }
}
