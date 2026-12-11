import type { PlayerInput } from "@catchme/shared";

/** What a bot knows about a player, read from the synced room state. */
export interface Seen {
  x: number;
  z: number;
  caught: boolean;
  role: string;
}

export interface BotView {
  me: Seen;
  /** Everyone else in the room, keyed by session id. */
  others: Seen[];
  /** Seconds the round has been running (for gentle variety), plus a random source in [0, 1). */
  random: () => number;
}

/** Per-bot persistent wander state so movement looks like a person steering, not noise. */
export interface BotMemory {
  seq: number;
  wanderAngle: number;
  wanderTicks: number;
  jumpCooldown: number;
}

export const newMemory = (random: () => number): BotMemory => ({
  seq: 0,
  wanderAngle: random() * Math.PI * 2,
  wanderTicks: 0,
  jumpCooldown: 0,
});

const unit = (dx: number, dz: number) => {
  const len = Math.hypot(dx, dz);
  return len < 1e-6 ? { x: 0, z: 0, len } : { x: dx / len, z: dz / len, len };
};

/**
 * One tick of bot input. The chaser runs at the nearest runner and dives when close; runners
 * flee the chaser, sprint when it is near, and jump and wander now and then.
 * Mutates `mem`; returns the input to send.
 */
export function botInput(mem: BotMemory, view: BotView): PlayerInput {
  const { me, others, random } = view;
  mem.seq += 1;
  mem.jumpCooldown = Math.max(0, mem.jumpCooldown - 1);
  let moveX = 0;
  let moveZ = 0;
  let sprint = false;
  let dive = false;
  let jump = false;

  if (me.role === "chaser") {
    let best: { x: number; z: number; len: number } | undefined;
    for (const o of others) {
      if (o.caught || o.role !== "runner") continue;
      const d = unit(o.x - me.x, o.z - me.z);
      if (!best || d.len < best.len) best = d;
    }
    if (best) {
      moveX = best.x;
      moveZ = best.z;
      sprint = best.len > 3 && best.len < 12;
      dive = best.len < 3 && random() < 0.15;
    }
  } else if (me.role === "runner" && !me.caught) {
    const chaser = others.find((o) => o.role === "chaser");
    if (--mem.wanderTicks <= 0) {
      mem.wanderAngle += (random() - 0.5) * Math.PI;
      mem.wanderTicks = 15 + Math.floor(random() * 45);
    }
    let fx = Math.cos(mem.wanderAngle);
    let fz = Math.sin(mem.wanderAngle);
    if (chaser) {
      const away = unit(me.x - chaser.x, me.z - chaser.z);
      if (away.len < 14) {
        fx = away.x * 0.8 + fx * 0.2;
        fz = away.z * 0.8 + fz * 0.2;
        sprint = away.len < 9;
        dive = away.len < 2.5 && random() < 0.2;
      }
    }
    // Drift back toward the middle so bots do not pile against the outer wall.
    const edge = Math.hypot(me.x, me.z);
    if (edge > 30) {
      fx -= (me.x / edge) * 0.8;
      fz -= (me.z / edge) * 0.8;
    }
    const n = unit(fx, fz);
    moveX = n.x;
    moveZ = n.z;
    if (mem.jumpCooldown === 0 && random() < 0.02) {
      jump = true;
      mem.jumpCooldown = 45;
    }
  }
  return { seq: mem.seq, moveX, moveZ, sprint, jump, dive, slide: false, use: false, aimX: 0, aimY: 0, aimZ: 0 };
}
