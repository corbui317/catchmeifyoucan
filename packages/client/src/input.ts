import type { PlayerInput } from "@catchme/shared";

/** Keyboard (WASD / arrows) to a per-tick input. Gamepad and mouse come in later tickets. */
export class KeyboardInput {
  private down = new Set<string>();

  constructor() {
    addEventListener("keydown", (e) => this.down.add(e.code));
    addEventListener("keyup", (e) => this.down.delete(e.code));
    addEventListener("blur", () => this.down.clear());
  }

  read(): PlayerInput {
    const k = (c: string) => (this.down.has(c) ? 1 : 0);
    return {
      moveX: k("KeyD") + k("ArrowRight") - k("KeyA") - k("ArrowLeft"),
      moveZ: k("KeyS") + k("ArrowDown") - k("KeyW") - k("ArrowUp"),
    };
  }
}
