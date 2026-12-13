import { mergeFrames } from "./mapping";
import type { InputFrame, InputSource } from "./types";

export * from "./types";
export * from "./mapping";
export * from "./bindings";
export { KeyboardMouseSource, GamepadSource } from "./sources";

/** Merges any number of input sources into one per-tick input. */
export class InputManager {
  constructor(private sources: InputSource[]) {}

  read(): InputFrame {
    return mergeFrames(this.sources.map((s) => s.poll()));
  }

  dispose() {
    this.sources.forEach((s) => s.dispose?.());
  }
}
