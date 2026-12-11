import { TUNING, type PlayerInput } from "@catchme/shared";
import type { MapSpots, Spot } from "./spots";

/** What a bot knows about a player, read from the synced room state. */
export interface Seen {
  x: number;
  z: number;
  caught: boolean;
  role: string;
  /** What the item slot holds ("" or missing for empty). */
  item?: string;
}

/** A pickup pad as the room state shows it. */
export interface PadSeen extends Spot {
  full: boolean;
}

export interface BotView {
  me: Seen;
  /** Everyone else in the room, keyed by session id. */
  others: Seen[];
  /** Seconds the round has been running (for gentle variety), plus a random source in [0, 1). */
  random: () => number;
  /** Pickup pads in the room, if any. */
  pads?: PadSeen[];
  /** Openings and grapple roofs of the map. */
  spots?: MapSpots;
}

/** What a bot has done, counted from its own inputs and item slot. */
export interface BotStats {
  slides: number;
  pickups: Record<string, number>;
  uses: Record<string, number>;
}

export const newStats = (): BotStats => ({ slides: 0, pickups: {}, uses: {} });

/** Per-bot persistent wander state so movement looks like a person steering, not noise. */
export interface BotMemory {
  seq: number;
  wanderAngle: number;
  wanderTicks: number;
  jumpCooldown: number;
  /** The opening this bot is heading to slide through, if any, and ticks left to get there. */
  goal?: Spot;
  goalTicks: number;
  slideCooldown: number;
  /** Whether use was down on the previous input, so a press is a fresh one. */
  usePrev: boolean;
  /** Ticks left to hold use while winding up a smoke throw. */
  smokeHold: number;
  lastItem: string;
  stats: BotStats;
}

export const newMemory = (random: () => number): BotMemory => ({
  seq: 0,
  wanderAngle: random() * Math.PI * 2,
  wanderTicks: 0,
  jumpCooldown: 0,
  goalTicks: 0,
  slideCooldown: 0,
  usePrev: false,
  smokeHold: 0,
  lastItem: "",
  stats: newStats(),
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
  mem.slideCooldown = Math.max(0, mem.slideCooldown - 1);
  trackItem(mem, me.item ?? "");
  let moveX = 0;
  let moveZ = 0;
  let sprint = false;
  let dive = false;
  let jump = false;
  let slide = false;
  let use = false;
  let aim = { x: 0, y: 0, z: 0 };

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
  if ((me.role === "chaser" || me.role === "runner") && !me.caught) {
    const foe = nearest(me, me.role === "chaser" ? others.filter((o) => o.role === "runner" && !o.caught) : others.filter((o) => o.role === "chaser"));

    // Head for a full pad when nothing is chasing us off, and now and then for an opening to slide through.
    const pad = me.item ? undefined : nearest(me, (view.pads ?? []).filter((p) => p.full));
    if (pad && pad.len < (me.role === "chaser" ? 12 : 30) && !(me.role === "runner" && foe && foe.len < 10)) {
      moveX = pad.x;
      moveZ = pad.z;
    } else {
      if (mem.goal && --mem.goalTicks <= 0) mem.goal = undefined;
      if (!mem.goal && mem.slideCooldown === 0 && random() < 0.05) {
        const o = nearest(me, view.spots?.openings ?? []);
        if (o && o.len < 25) {
          mem.goal = { x: me.x + o.x * o.len, z: me.z + o.z * o.len };
          mem.goalTicks = 90;
        }
      }
      if (mem.goal) {
        const g = unit(mem.goal.x - me.x, mem.goal.z - me.z);
        moveX = g.x;
        moveZ = g.z;
        sprint = true;
        if (g.len < 4) {
          slide = true;
          mem.slideCooldown = 120;
          mem.goal = undefined;
        }
      }
    }

    const item = me.item ?? "";
    if (!item) mem.smokeHold = 0;
    if (item === "pistol" && foe && foe.len < 35 && random() < 0.3) {
      // Shots start at the camera pivot, above the body: tilt down to the target's middle (same ground assumed).
      aim = { x: foe.x, y: -(TUNING.aimOriginHeight - TUNING.pistolHitHeight / 2) / Math.max(foe.len, 1e-6), z: foe.z };
      use = !mem.usePrev;
    } else if (item === "grapple" && random() < 0.2) {
      const roof = nearest(me, view.spots?.roofs ?? []);
      if (roof && roof.len < 18) {
        aim = { x: roof.x, y: 0.15, z: roof.z };
        use = !mem.usePrev;
      }
    } else if (item === "smoke") {
      if (mem.smokeHold === 0 && !mem.usePrev && foe && foe.len < 12 && random() < 0.1) mem.smokeHold = 4;
      if (mem.smokeHold > 0) {
        mem.smokeHold -= 1;
        use = true;
        aim = foe ? { x: foe.x, y: 0, z: foe.z } : { x: moveX, y: 0, z: moveZ };
      }
    }
  }
  mem.usePrev = use;
  if (slide) mem.stats.slides += 1;
  return { seq: mem.seq, moveX, moveZ, sprint: sprint || slide, jump, dive, slide, use, aimX: aim.x, aimY: aim.y, aimZ: aim.z };
}

/** The nearest of `things` as a unit direction from `me` plus its distance, or undefined for none. */
function nearest(me: Seen, things: Spot[]): { x: number; z: number; len: number } | undefined {
  let best: { x: number; z: number; len: number } | undefined;
  for (const t of things) {
    const d = unit(t.x - me.x, t.z - me.z);
    if (!best || d.len < best.len) best = d;
  }
  return best;
}

/** Count item pickups (slot filled) and uses (slot emptied) as they show up in the synced state. */
function trackItem(mem: BotMemory, item: string) {
  const { pickups, uses } = mem.stats;
  if (item && item !== mem.lastItem) pickups[item] = (pickups[item] ?? 0) + 1;
  else if (!item && mem.lastItem) uses[mem.lastItem] = (uses[mem.lastItem] ?? 0) + 1;
  mem.lastItem = item;
}
