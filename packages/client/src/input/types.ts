/** One tick of device-independent input. Every consumer reads this and nothing device-specific. */
export interface InputFrame {
  /** Camera-relative movement, -1..1 per axis. x is right, z is back (toward the camera). */
  moveX: number;
  moveZ: number;
  /** Look movement accumulated since the previous read, in radians (right / down are positive). */
  lookDX: number;
  lookDY: number;
  sprint: boolean;
  jump: boolean;
  dive: boolean;
  slide: boolean;
  /** Use the held item: left mouse button or right bumper. */
  use: boolean;
  quickChat: boolean;
  /** Use what is in front of you (the lobby dashboard): F or Y. */
  interact: boolean;
  /** -1 previous, 0 none, 1 next. */
  spectateCycle: -1 | 0 | 1;
}

export const EMPTY_FRAME: InputFrame = {
  moveX: 0,
  moveZ: 0,
  lookDX: 0,
  lookDY: 0,
  sprint: false,
  jump: false,
  dive: false,
  slide: false,
  use: false,
  quickChat: false,
  interact: false,
  spectateCycle: 0,
};

/**
 * A device that contributes to the per-tick input. To add a new device (e.g. touch),
 * implement this and pass it to InputManager. Nothing outside the input layer changes.
 */
export interface InputSource {
  /** Return what this device did since the last call. Omitted fields mean "nothing". */
  poll(): Partial<InputFrame>;
  dispose?(): void;
}
