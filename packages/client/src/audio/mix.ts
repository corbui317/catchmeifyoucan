/** Pure audio-mixing rules (no Web Audio here), so they can be unit tested. */

export const FOOTSTEP_FULL_DISTANCE = 2;
export const FOOTSTEP_MAX_DISTANCE = 25;
/** Horizontal distance a player travels per footstep. */
export const STRIDE = 2.2;

export const HEARTBEAT_NEAR_DISTANCE = 3;
export const HEARTBEAT_FAR_DISTANCE = 30;
export const HEARTBEAT_SLOW_INTERVAL = 1.2;
export const HEARTBEAT_FAST_INTERVAL = 0.35;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Gain 0..1 for a sound `distance` away: full when close, fading smoothly to silence. */
export function positionalGain(distance: number): number {
  const t = clamp01((distance - FOOTSTEP_FULL_DISTANCE) / (FOOTSTEP_MAX_DISTANCE - FOOTSTEP_FULL_DISTANCE));
  return (1 - t) * (1 - t);
}

/** Quietest the finish-button cheer gets: it is a lobby-wide event, so even the far end of the stadium hears it. */
export const COURSE_FINISH_MIN_GAIN = 0.5;

/** Gain 0..1 for the finish-button cheer heard `distance` from the button: full nearby, never below the floor. */
export function courseFinishGain(distance: number): number {
  return Math.max(COURSE_FINISH_MIN_GAIN, positionalGain(distance));
}

/** Seconds between heartbeats: slow when the chaser is far, fast when close. */
export function heartbeatInterval(chaserDistance: number): number {
  const t = clamp01(
    (chaserDistance - HEARTBEAT_NEAR_DISTANCE) / (HEARTBEAT_FAR_DISTANCE - HEARTBEAT_NEAR_DISTANCE),
  );
  return HEARTBEAT_FAST_INTERVAL + (HEARTBEAT_SLOW_INTERVAL - HEARTBEAT_FAST_INTERVAL) * t;
}

/** Emits a footstep each time a player has moved one stride on the ground. */
export class StepTracker {
  private travelled = 0;
  private last: { x: number; y: number; z: number } | null = null;

  /** Returns true when a footstep should play for this new position. */
  update(pos: { x: number; y: number; z: number }, grounded: boolean): boolean {
    const prev = this.last;
    this.last = { x: pos.x, y: pos.y, z: pos.z };
    if (!prev || !grounded) return false;
    this.travelled += Math.hypot(pos.x - prev.x, pos.z - prev.z);
    if (this.travelled < STRIDE - 1e-6) return false;
    this.travelled = Math.max(0, this.travelled - STRIDE);
    return true;
  }

  reset() {
    this.travelled = 0;
    this.last = null;
  }
}
