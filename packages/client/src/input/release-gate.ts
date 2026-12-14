import type { InputFrame } from "./types";

type ButtonAction = "jump" | "dive" | "slide" | "use" | "quickChat" | "interact";
const BUTTONS: readonly ButtonAction[] = ["jump", "dive", "slide", "use", "quickChat", "interact"];

/**
 * After a menu closes, buttons still held from closing it (the pad A that pressed Close) must not reach play
 * until they are let go. `close()` when the menu closes; `filter` every tick clears those buttons from the frame.
 */
export class ReleaseGate {
  private waiting = false;

  close() {
    this.waiting = true;
  }

  filter(frame: InputFrame) {
    if (!this.waiting) return;
    if (!BUTTONS.some((b) => frame[b])) {
      this.waiting = false;
      return;
    }
    for (const b of BUTTONS) frame[b] = false;
  }
}
