import type { PlayerInput } from "@catchme/shared";

/** Keyboard (WASD / arrows, Shift sprint, Space jump, E / Ctrl dive) to a per-tick input. Gamepad and mouse come in later tickets. */
export class KeyboardInput {
  private down = new Set<string>();
  private seq = 0;

  constructor() {
    addEventListener("keydown", (e) => this.down.add(e.code));
    addEventListener("keyup", (e) => this.down.delete(e.code));
    addEventListener("blur", () => this.down.clear());
  }

  /** Sample the keys into the next numbered input. */
  read(): PlayerInput {
    const d = (...codes: string[]) => codes.some((c) => this.down.has(c));
    const k = (...codes: string[]) => (d(...codes) ? 1 : 0);
    return {
      seq: ++this.seq,
      moveX: k("KeyD", "ArrowRight") - k("KeyA", "ArrowLeft"),
      moveZ: k("KeyS", "ArrowDown") - k("KeyW", "ArrowUp"),
      sprint: d("ShiftLeft", "ShiftRight"),
      jump: d("Space"),
      dive: d("KeyE", "ControlLeft", "ControlRight"),
    };
  }
}
