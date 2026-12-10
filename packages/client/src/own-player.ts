import { Predictor, type MapDef, TICK_DT, TUNING, type PlayerInput, type PlayerState } from "@catchme/shared";

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Whether the server ignores this player's movement right now (caught, spectating, or chaser in the head start). */
export function movementFrozen(phase: string, me: { role: string; caught: boolean } | undefined): boolean {
  if (!me) return false;
  return me.caught || me.role === "spectator" || (phase === "headstart" && me.role === "chaser");
}

/**
 * The local player: predicted at the tick rate, corrected by the server, and blended to display rate.
 * Server states must be read from the synced state, never written back to it, or a correction would
 * be computed against our own prediction instead of the server's view.
 */
export class OwnPlayer {
  private readonly predictor: Predictor;
  /** Predicted state one tick before `predictor.state`, for blending. */
  private prev: PlayerState;
  private lastTickAt = 0;
  /** Visual correction that decays to zero, so small server fixes don't snap. */
  readonly offset: Vec3 = { x: 0, y: 0, z: 0 };

  constructor(initial: PlayerState, map: MapDef) {
    this.predictor = new Predictor(initial, map);
    this.prev = initial;
  }

  /** Switch the map prediction runs on (the host picked another in the lobby). */
  setMap(map: MapDef) {
    this.predictor.map = map;
  }

  /** The latest predicted state. */
  get state(): PlayerState {
    return this.predictor.state;
  }

  /** Jump straight to a state (on first sync), with no blending or correction. */
  reset(state: PlayerState) {
    this.predictor.state = state;
    this.prev = state;
    this.offset.x = this.offset.y = this.offset.z = 0;
  }

  /** Predict one tick of input, applied at time `now` (ms). */
  tick(input: PlayerInput, now: number) {
    this.prev = this.predictor.state;
    this.predictor.apply(input);
    this.lastTickAt = now;
  }

  /**
   * Rewind to the server's state and replay what it hasn't seen. Small differences go into the
   * offset and shift the blend start too, so the rendered position does not move at that instant;
   * large ones (teleports, respawns) snap.
   */
  onServerState(server: PlayerState, lastSeq: number) {
    const before = this.predictor.state;
    const after = this.predictor.reconcile(server, lastSeq);
    const dx = before.x - after.x, dy = before.y - after.y, dz = before.z - after.z;
    if (dx === 0 && dy === 0 && dz === 0) return;
    if (Math.hypot(dx, dy, dz) > TUNING.reconcileSnapDistance) {
      this.prev = after;
      this.offset.x = this.offset.y = this.offset.z = 0;
      return;
    }
    this.prev = { ...this.prev, x: this.prev.x - dx, y: this.prev.y - dy, z: this.prev.z - dz };
    this.offset.x += dx;
    this.offset.y += dy;
    this.offset.z += dz;
  }

  /** Let the visual correction fade over `dt` seconds. */
  decay(dt: number) {
    const k = Math.exp(-TUNING.reconcileSmoothing * dt);
    this.offset.x *= k;
    this.offset.y *= k;
    this.offset.z *= k;
  }

  /**
   * Horizontal speed over the last predicted tick (units/s). Unlike the rendered position, this leaves out
   * the easing of server corrections, so a correction never reads as a burst of speed.
   */
  horizontalSpeed(): number {
    const cur = this.predictor.state;
    return Math.hypot(cur.x - this.prev.x, cur.z - this.prev.z) / TICK_DT;
  }

  /** Position to draw at time `now` (ms): blended between the last two predicted ticks, plus the offset. */
  renderPosition(now: number): Vec3 {
    const a = Math.min(1, Math.max(0, (now - this.lastTickAt) / (TICK_DT * 1000)));
    const cur = this.predictor.state;
    return {
      x: this.prev.x + (cur.x - this.prev.x) * a + this.offset.x,
      y: this.prev.y + (cur.y - this.prev.y) * a + this.offset.y,
      z: this.prev.z + (cur.z - this.prev.z) * a + this.offset.z,
    };
  }
}
