import { TUNING } from "./config";
import type { MapDef } from "./map";
import type { ItemType } from "./pickups";
import { grappleSeconds, grappleTarget } from "./grapple";
import { smokeLanding, type SmokeCloud } from "./smoke";
import { pointAlong, shotBlockedAt, shotRay, type ShotRay, type Vec3 } from "./pistol";
import type { PlayerInput, PlayerState } from "./sim";

/** What using an item looks like to everyone: a shot, a smoke bomb landing or a grapple line. */
export type ItemEvent =
  /**
   * A pistol shot: where it ended, whether it stunned someone (`hitId`) or hit an invulnerable player
   * (`wasted`). The pistol is spent either way.
   */
  | { type: "shot"; shooterId: string; from: Vec3; to: Vec3; hitId?: string; wasted?: boolean }
  /** A smoke bomb landed: where, thrown by whom. */
  | { type: "smoke"; throwerId: string; at: Vec3 }
  /** A grapple fired: where the line ended, and whether it latched (`hit`, which spends the grapple and starts the pull). */
  | { type: "grapple"; playerId: string; from: Vec3; to: Vec3; hit: boolean };

/** The result of one player's use input this tick. A grapple that latches has already started the pull on the user's state. */
export interface ItemUse {
  /** The item is used up: empty the slot. */
  spent: boolean;
  event?: ItemEvent;
  /** Who a pistol shot knocks down. */
  stunId?: string;
  /** A smoke cloud to add. */
  cloud?: SmokeCloud;
}

/** The world an item is used in: the map, the nearest player a shot ray enters (never the shooter), and who is invulnerable. */
export interface ItemWorld {
  map: MapDef;
  nearestHit(shooterId: string, ray: ShotRay): { id: string; t: number } | undefined;
  isInvulnerable(id: string): boolean;
}

const NOTHING: ItemUse = { spent: false };

/**
 * Apply one player's use input to the item they hold, the same way in a round and in the lobby.
 * `wasHeld` is whether use was down on their previous input; `able` is false while they can't act
 * (caught, frozen, knocked down). The pistol and grapple fire on a fresh press; smoke shows its arc
 * while held and is thrown on release.
 */
export function useItem(world: ItemWorld, id: string, me: PlayerState, item: ItemType | undefined, input: PlayerInput, wasHeld: boolean, able: boolean): ItemUse {
  if (!item || !able) return NOTHING;
  if (item === "smoke") {
    if (!wasHeld || input.use) return NOTHING;
    const at = smokeLanding(world.map, me, me, input);
    return { spent: true, cloud: { ...at, left: TUNING.smokeSeconds }, event: { type: "smoke", throwerId: id, at } };
  }
  if (!input.use || wasHeld) return NOTHING;
  if (item === "grapple") return fireGrapple(world.map, id, me, input);
  const ray = shotRay(me, me, input);
  const wall = shotBlockedAt(world.map, ray);
  let target = world.nearestHit(id, ray);
  if (target && target.t > wall) target = undefined;
  const to = pointAlong(ray, Math.min(target?.t ?? Infinity, wall, TUNING.pistolRange));
  if (target && world.isInvulnerable(target.id)) return { spent: true, event: { type: "shot", shooterId: id, from: ray.origin, to, wasted: true } };
  return {
    spent: true,
    ...(target ? { stunId: target.id } : {}),
    event: { type: "shot", shooterId: id, from: ray.origin, to, ...(target ? { hitId: target.id } : {}) },
  };
}

/**
 * Fire the grapple along the crosshair. It can't be used while climbing or already pulling. A miss keeps
 * the item; a hit spends it and starts the pull (ending any dive or slide).
 */
function fireGrapple(map: MapDef, id: string, me: PlayerState, input: PlayerInput): ItemUse {
  if (me.climb > 0 || me.grapple > 1e-9) return NOTHING;
  const ray = shotRay(me, me, input);
  const target = grappleTarget(map, ray);
  if (!target) return { spent: false, event: { type: "grapple", playerId: id, from: ray.origin, to: pointAlong(ray, TUNING.grappleRange), hit: false } };
  Object.assign(me, {
    grapple: grappleSeconds(me, target.land), grappleX: target.land.x, grappleY: target.land.y, grappleZ: target.land.z,
    dive: 0, diveTimer: 0, slide: 0, slideTimer: 0, slideBlend: 0, vy: 0,
  });
  return { spent: true, event: { type: "grapple", playerId: id, from: ray.origin, to: target.hit, hit: true } };
}
