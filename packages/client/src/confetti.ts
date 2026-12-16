/** Finish-button confetti: pure particle pool and tone-down rules, kept free of Three.js so it can be unit-tested. */
import { TUNING } from "@catchme/shared";
import type { Quality } from "./settings/settings";

export const CONFETTI_CAPACITY = 160;
export const CONFETTI_LIFE = 2.2;
const GRAVITY = 7;

/** How many pieces one burst throws: fewer with reduced motion and again fewer at Low quality. */
export function confettiCount(reducedMotion: boolean, quality: Quality): number {
  const full = 70;
  return Math.round(full * (reducedMotion ? 0.35 : 1) * (quality === "low" ? 0.5 : 1));
}

/** How far the button is pressed down (0 up, 1 fully down): drops at once, then rises back over the last half second. */
export function buttonPress(left: number): number {
  if (left <= 0) return 0;
  return Math.min(1, left / 0.5);
}

export interface Piece {
  active: boolean;
  age: number;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  spin: number;
}

/** A fixed pool; a burst past capacity recycles the oldest pieces. */
export class ConfettiField {
  readonly pieces: Piece[] = Array.from({ length: CONFETTI_CAPACITY }, () => ({ active: false, age: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spin: 0 }));
  private next = 0;

  /** Throw `count` pieces up and outward from a point; `speed` scales how hard (lower when toned down). Returns the pool slots used. */
  burst(x: number, y: number, z: number, count: number, speed = 1, rng: () => number = Math.random): number[] {
    const slots: number[] = [];
    for (let i = 0; i < count; i++) {
      slots.push(this.next);
      const p = this.pieces[this.next]!;
      this.next = (this.next + 1) % this.pieces.length;
      const a = rng() * Math.PI * 2;
      const out = (1.5 + rng() * 3) * speed;
      p.active = true;
      p.age = 0;
      p.x = x; p.y = y; p.z = z;
      p.vx = Math.cos(a) * out; p.vz = Math.sin(a) * out; p.vy = (6 + rng() * 4) * speed;
      p.spin = rng() * 10;
    }
    return slots;
  }

  update(dt: number) {
    for (const p of this.pieces) {
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= CONFETTI_LIFE) { p.active = false; continue; }
      p.vy -= GRAVITY * dt;
      p.vx *= 1 - 0.8 * dt; p.vz *= 1 - 0.8 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.spin += dt * 8;
    }
  }

  /** Drop every piece at once (the course went out of sight). */
  clear() {
    for (const p of this.pieces) p.active = false;
  }

  get activeCount() { return this.pieces.reduce((n, p) => n + (p.active ? 1 : 0), 0); }
}

/** Seconds the button stays down after a press (the server's cooldown). */
export const BUTTON_DOWN_SECONDS = TUNING.courseButtonCooldownSeconds;
