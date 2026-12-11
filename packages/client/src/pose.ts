/** Pure animation maths for the character, kept free of Three.js so it can be unit-tested. */

export interface PoseInput {
  /** Horizontal speed in world units per second. */
  speed: number;
  /** Off the ground (jumping or falling). */
  airborne: boolean;
  /** Dive phase from the sim: 0 none, 1 lunge, 2 on the ground. */
  dive: number;
  /** 1 while sliding. */
  slide: number;
  /** 1 while on a ladder; `speed` is then the vertical climbing speed. */
  climb?: number;
  /** Caught runners are knocked down. */
  caught: boolean;
  /** Seconds left knocked down by a pistol hit; flat on the back like a catch while above 0. */
  stun?: number;
  /** Running cycle phase in radians, advanced by the caller. */
  phase: number;
}

export interface Pose {
  /** Limb swing angles in radians (positive swings forward). */
  legL: number;
  legR: number;
  armL: number;
  armR: number;
  /** Body lean about the x axis (positive leans forward). */
  pitch: number;
  /** Vertical bob added to the body. */
  bob: number;
  /** 0 = standing, 1 = fully knocked down onto the back. */
  lie: number;
}

const RUN_SPEED = 8;

export function computePose(i: PoseInput): Pose {
  if (i.caught || (i.stun ?? 0) > 0) return { legL: 0.3, legR: -0.2, armL: -2.4, armR: -1.9, pitch: 0, bob: 0, lie: 1 };
  if (i.climb === 1) {
    // Hands and feet alternate up the rungs, hanging still when not moving.
    const amp = Math.min(1, i.speed / 3);
    const s = Math.sin(i.phase) * 0.7 * amp;
    return { legL: 0.5 + s, legR: 0.5 - s, armL: -2.5 + s, armR: -2.5 - s, pitch: 0.15, bob: 0, lie: 0 };
  }
  if (i.slide === 1) return { legL: 1.4, legR: 1.2, armL: -0.9, armR: -0.7, pitch: -1.05, bob: -0.45, lie: 0 };
  if (i.dive === 1) return { legL: -0.6, legR: -0.6, armL: Math.PI, armR: Math.PI, pitch: Math.PI / 2 - 0.2, bob: 0, lie: 0 };
  if (i.dive === 2) return { legL: -0.2, legR: -0.2, armL: Math.PI, armR: Math.PI, pitch: Math.PI / 2, bob: 0, lie: 0 };
  if (i.airborne) return { legL: 0.7, legR: -0.5, armL: -2.6, armR: -2.6, pitch: 0.1, bob: 0, lie: 0 };
  const amp = Math.min(1, i.speed / RUN_SPEED);
  const s = Math.sin(i.phase) * 0.9 * amp;
  return { legL: s, legR: -s, armL: -s, armR: s, pitch: 0.25 * amp, bob: Math.abs(Math.cos(i.phase)) * 0.1 * amp, lie: 0 };
}

/** Advance the run cycle; faster movement steps faster. */
export const advancePhase = (phase: number, speed: number, dt: number): number => phase + dt * (2 + speed * 1.2);
