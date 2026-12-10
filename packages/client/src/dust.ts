/** Sprint dust: pure emit rule and a fixed-size particle pool, kept free of Three.js so it can be unit-tested. */
import { DIVE_NONE, TUNING } from "@catchme/shared";

/** Fastest walk: the chaser's boosted run speed. */
const FASTEST_WALK = TUNING.moveSpeed * TUNING.chaserSpeedMultiplier;
/** Slowest sprint: a runner's sprint, with no chaser boost. */
const SLOWEST_SPRINT = TUNING.moveSpeed * TUNING.sprintMultiplier;
/** Halfway between the fastest walk and the slowest sprint, in world units per second. */
export const SPRINT_SPEED = (FASTEST_WALK + SLOWEST_SPRINT) / 2;

export interface DustInput {
  speed: number;
  airborne: boolean;
  /** Dive phase from the sim: 0 none, 1 lunge, 2 on the ground. */
  dive: number;
  caught: boolean;
}

/** Only a sprint on the ground kicks up dust: not walking, jumping, diving or lying knocked down. */
export function shouldEmitDust(i: DustInput): boolean {
  return !i.caught && !i.airborne && i.dive === DIVE_NONE && i.speed >= SPRINT_SPEED;
}

export const DUST_CAPACITY = 96;
export const DUST_LIFE = 0.45;
/** Seconds between puffs from one sprinting player. */
export const DUST_INTERVAL = 0.07;

export interface Puff {
  active: boolean;
  age: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

/** A fixed pool: spawning past capacity recycles the oldest puff, and nothing is allocated after construction. */
export class DustField {
  readonly puffs: Puff[] = Array.from({ length: DUST_CAPACITY }, () => ({ active: false, age: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }));
  private next = 0;

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number) {
    const p = this.puffs[this.next]!;
    this.next = (this.next + 1) % this.puffs.length;
    p.active = true;
    p.age = 0;
    p.x = x; p.y = y; p.z = z;
    p.vx = vx; p.vy = vy; p.vz = vz;
  }

  update(dt: number) {
    for (const p of this.puffs) {
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= DUST_LIFE) { p.active = false; continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    }
  }

  get activeCount() {
    return this.puffs.reduce((n, p) => n + (p.active ? 1 : 0), 0);
  }
}

/** Puff size over its life: pops in, swells, then shrinks away. */
export const puffScale = (age: number): number => {
  const t = Math.min(1, Math.max(0, age / DUST_LIFE));
  return 0.22 * Math.sin(Math.PI * Math.sqrt(t)) + 0.02;
};
