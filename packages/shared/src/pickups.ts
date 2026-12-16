import { TUNING } from "./config";
import {
  groundHeight, groundHeightUnderBody, pushOutOfMapCover, pushOutOfWall, surfaceHeight, type MapDef,
} from "./map";

/** Everything a pad can hold. Power-ups apply on touch and time out. */
export const POWER_UP_TYPES = ["doubleJump", "glide", "invulnerable"] as const;
export type PowerUpType = (typeof POWER_UP_TYPES)[number];

/** Items go into the one item slot and are used when the player chooses. */
export const ITEM_TYPES = ["pistol", "grapple", "smoke"] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

/** Everything a pad can hold. */
export const PICKUP_TYPES = [...POWER_UP_TYPES, ...ITEM_TYPES] as const;
export type PickupType = (typeof PICKUP_TYPES)[number];

export const isItem = (kind: string): kind is ItemType => (ITEM_TYPES as readonly string[]).includes(kind);

/** Relative chance of each pickup when a pad fills. A missing or 0 weight means it never rolls. */
export type PickupOdds = Partial<Record<PickupType, number>>;
export const DEFAULT_ODDS: Readonly<PickupOdds> = { doubleJump: 1, glide: 1, invulnerable: 1, pistol: 1, grapple: 1, smoke: 1 };

/** How long each power-up lasts once taken (seconds). */
export const POWER_UP_SECONDS: Readonly<Record<PowerUpType, number>> = {
  doubleJump: TUNING.doubleJumpSeconds,
  glide: TUNING.glideSeconds,
  invulnerable: TUNING.invulnerableSeconds,
};

/** Pick a pickup type by weight with `rng` in [0, 1). Undefined when every weight is 0. */
export function rollPickup(odds: PickupOdds, rng: () => number): PickupType | undefined {
  const weights = PICKUP_TYPES.map((t) => Math.max(0, odds[t] ?? 0));
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) return undefined;
  let r = rng() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i]!;
    if (r < 0) return PICKUP_TYPES[i];
  }
  return PICKUP_TYPES[PICKUP_TYPES.length - 1];
}

export interface PadSite {
  x: number;
  y: number;
  z: number;
  /** A pad that only ever holds this pickup, ignoring odds and cycling (the lobby course's pads). */
  fixedKind?: PickupType;
}

function padIsClear(map: MapDef, x: number, z: number): boolean {
  const r = TUNING.padRadius;
  if (Math.hypot(x, z) > (map.border?.innerRadius ?? map.outerRadius) - r) return false;
  if (Math.hypot(x - map.chaserSpawn.x, z - map.chaserSpawn.z) < TUNING.padMinChaserDistance) return false;
  let p = { x, z };
  for (const w of map.walls) p = pushOutOfWall(w, p.x, p.z, r);
  p = pushOutOfMapCover(map, p.x, p.z, r);
  if (p.x !== x || p.z !== z) return false;
  // Flat ground under the whole pad: no slopes or ledges.
  const y = groundHeight(map, x, z);
  return Math.abs(groundHeightUnderBody(map, x, z, r) - y) < 0.01 && Math.abs(groundHeight(map, x - r, z - r) - y) < 0.01 && Math.abs(groundHeight(map, x + r, z + r) - y) < 0.01;
}

const siteCache = new WeakMap<MapDef, readonly PadSite[]>();

/**
 * Where the pads on `map` are: each ring of its plan spread evenly, then nudged along the ring and
 * radially to the closest spot that is clear of walls, cover, slopes and the chaser's spawn.
 * Deterministic, so server and clients agree without sending positions.
 */
export function padSites(map: MapDef): readonly PadSite[] {
  const cached = siteCache.get(map);
  if (cached) return cached;
  // A pad stands on whatever walkable top is at its spot (the lobby course's platforms), else on the ground.
  const sites: PadSite[] = (map.padSpots ?? []).map((s) => ({ x: s.x, y: surfaceHeight(map, s.x, s.z), z: s.z, ...(s.kind ? { fixedKind: s.kind } : {}) }));
  for (const ring of map.padPlan ?? []) {
    for (let k = 0; k < ring.count; k++) {
      const angle = ring.offset + (2 * Math.PI * k) / ring.count;
      let found: PadSite | undefined;
      // Try offsets in growing distance order: radial then angular steps.
      for (let step = 0; step <= 40 && !found; step++) {
        for (const dr of step === 0 ? [0] : [step * 0.5, -step * 0.5]) {
          for (const da of step === 0 ? [0] : [step * 0.02, -step * 0.02, 0]) {
            const a = angle + da;
            const x = Math.cos(a) * (ring.radius + dr);
            const z = Math.sin(a) * (ring.radius + dr);
            if (padIsClear(map, x, z)) {
              found = { x, y: groundHeight(map, x, z), z };
              break;
            }
          }
          if (found) break;
        }
      }
      if (found) sites.push(found);
    }
  }
  siteCache.set(map, sites);
  return sites;
}

export interface Pad extends PadSite {
  full: boolean;
  /** Seconds until it fills again; 0 while full. */
  refillLeft: number;
  /** What it holds while full. */
  kind: PickupType | "";
}

export interface PadTaken {
  playerId: string;
  padIndex: number;
  kind: PickupType;
}

interface Body {
  x: number;
  y: number;
  z: number;
}

/**
 * The pads of one round. Every pad starts full; touching one gives its pickup to a single player and
 * empties it for padRefillSeconds, after which it fills with a newly rolled pickup. No timers outside
 * `step`, so it is driven by the round's fixed ticks.
 */
export class PickupField {
  readonly pads: Pad[];
  /** Per pad: the next type to hold in cycling mode. */
  private next: number[];
  /** Per pad: the one pickup it always holds, if fixed (see PadSite.fixedKind). */
  private readonly fixed: (PickupType | undefined)[];

  /**
   * `cycle` makes every pad go through all the pickup types in order (ignoring `odds` and `rng`)
   * instead of rolling, as in the lobby. `refillSeconds` is how long a taken pad stays empty.
   */
  constructor(
    sites: readonly PadSite[],
    private odds: PickupOdds = DEFAULT_ODDS,
    private rng: () => number = Math.random,
    private opts: { cycle?: boolean; refillSeconds?: number } = {},
  ) {
    this.pads = sites.map((s) => ({ x: s.x, y: s.y, z: s.z, full: false, refillLeft: 0, kind: "" as const }));
    this.fixed = sites.map((s) => s.fixedKind);
    this.next = sites.map(() => 0);
    this.reset();
  }

  /** Whether pad `padIndex` always holds the same pickup. */
  isFixed(padIndex: number): boolean {
    return this.fixed[padIndex] !== undefined;
  }

  /** Every pad full, each with a fresh roll (cycling pads start over at the first type). */
  reset() {
    this.next = this.pads.map(() => 0);
    for (const pad of this.pads) this.fill(pad);
  }

  /** Advance refill timers by `dt` seconds. */
  step(dt: number) {
    for (const pad of this.pads) {
      if (pad.full) continue;
      pad.refillLeft = Math.max(0, pad.refillLeft - dt);
      if (pad.refillLeft <= 1e-9) this.fill(pad);
    }
  }

  /**
   * Hand each full pad to the nearest player touching it (ties go to whoever comes first in `bodies`)
   * and empty it. `canTake` lets a player refuse a pickup (a full item slot): such a player does not
   * count as touching, so the pad stays full for someone else. Returns what was taken.
   */
  collect(bodies: ReadonlyMap<string, Body>, canTake: (playerId: string, kind: PickupType, padIndex: number) => boolean = () => true): PadTaken[] {
    const taken: PadTaken[] = [];
    const served = new Set<string>();
    this.pads.forEach((pad, padIndex) => {
      if (!pad.full || pad.kind === "") return;
      let best: string | undefined;
      let bestD = Infinity;
      for (const [id, b] of bodies) {
        const d = Math.hypot(b.x - pad.x, b.z - pad.z);
        if (!served.has(id) && canTake(id, pad.kind as PickupType, padIndex) && d <= TUNING.padRadius && Math.abs(b.y - pad.y) <= TUNING.padTouchHeight && d < bestD) {
          best = id;
          bestD = d;
        }
      }
      if (best === undefined) return;
      served.add(best);
      taken.push({ playerId: best, padIndex, kind: pad.kind });
      pad.full = false;
      pad.kind = "";
      pad.refillLeft = this.opts.refillSeconds ?? TUNING.padRefillSeconds;
    });
    return taken;
  }

  private fill(pad: Pad) {
    let kind: PickupType | undefined;
    const i = this.pads.indexOf(pad);
    if (this.fixed[i]) kind = this.fixed[i];
    else if (this.opts.cycle) {
      kind = PICKUP_TYPES[this.next[i]! % PICKUP_TYPES.length];
      this.next[i] = (this.next[i]! + 1) % PICKUP_TYPES.length;
    } else kind = rollPickup(this.odds, this.rng);
    pad.full = kind !== undefined;
    pad.kind = kind ?? "";
    pad.refillLeft = 0;
  }
}
