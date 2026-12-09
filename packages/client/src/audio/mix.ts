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

export interface Volumes {
  music: number;
  sfx: number;
}
export const DEFAULT_VOLUMES: Volumes = { music: 0.4, sfx: 0.8 };
const STORAGE_KEY = "catchme.volumes";

type Store = Pick<Storage, "getItem" | "setItem">;

export function loadVolumes(store: Store): Volumes {
  try {
    const raw = JSON.parse(store.getItem(STORAGE_KEY) ?? "null");
    const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? clamp01(v) : d);
    return { music: num(raw?.music, DEFAULT_VOLUMES.music), sfx: num(raw?.sfx, DEFAULT_VOLUMES.sfx) };
  } catch {
    return { ...DEFAULT_VOLUMES };
  }
}

export function saveVolumes(store: Store, v: Volumes) {
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(v));
  } catch {
    /* storage unavailable (private mode): volumes just won't persist */
  }
}
