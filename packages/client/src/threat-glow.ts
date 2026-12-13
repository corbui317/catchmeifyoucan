/** Runner threat glow: a red screen-edge glow toward the chaser. Pure rules, so they are testable. */
import { inRound } from "./hud-rules";

export const GLOW_RANGE = 25;


/** Only free runners, during a round (head start included), see the glow. */
export function showThreatGlow(role: string, caught: boolean, phase: string): boolean {
  return role === "runner" && !caught && inRound(phase);
}

export interface Glow {
  /** Radians relative to the camera: 0 is straight ahead, +PI/2 is the right edge, PI is behind. */
  angle: number;
  /** 0 at GLOW_RANGE or farther, rising smoothly to 1 as the chaser reaches the runner. */
  intensity: number;
}

/**
 * Direction and strength of the glow. `cameraYaw` is the orbit yaw (the camera looks along
 * (-sin yaw, -cos yaw) on the ground plane). Direction only: the result carries no position.
 */
export function threatGlow(
  cameraYaw: number,
  runner: { x: number; z: number },
  chaser: { x: number; z: number },
): Glow {
  const dx = chaser.x - runner.x;
  const dz = chaser.z - runner.z;
  const dist = Math.hypot(dx, dz);
  const t = Math.min(1, Math.max(0, 1 - dist / GLOW_RANGE));
  const intensity = t * t * (3 - 2 * t);
  if (dist < 1e-6) return { angle: 0, intensity };
  const fx = -Math.sin(cameraYaw);
  const fz = -Math.cos(cameraYaw);
  // Screen-right of forward (fx, fz) on the ground plane is (-fz, fx).
  const angle = Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz);
  return { angle, intensity };
}

/** Where on the screen edge (0..1 for both axes) the glow is centred for a given angle. */
export function glowAnchor(angle: number): { x: number; y: number } {
  const sx = Math.sin(angle);
  const sy = -Math.cos(angle); // ahead is the top edge
  const k = 0.5 / Math.max(Math.abs(sx), Math.abs(sy));
  return { x: 0.5 + sx * k, y: 0.5 + sy * k };
}

/** Smooth the shown intensity toward the target so the glow fades instead of popping. */
export function fadeToward(current: number, target: number, dt: number, rate = 6): number {
  const k = 1 - Math.exp(-rate * dt);
  return current + (target - current) * k;
}

/** Opacity to draw the glow at: the faded intensity scaled by the player's strength setting, kept in 0..1. */
export function glowOpacity(shown: number, strength: number): number {
  const o = Math.min(1, Math.max(0, shown * strength));
  return o < 0.01 ? 0 : o;
}
