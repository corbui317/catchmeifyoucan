import { TUNING } from "./config";
import { groundHeight, type MapDef } from "./map";
import type { PlayerInput } from "./sim";
import type { Vec3 } from "./pistol";

/** A smoke cloud: where it sits on the ground and the seconds it has left. */
export interface SmokeCloud extends Vec3 {
  left: number;
}

/**
 * Where a smoke bomb thrown by a player standing at `feet` lands. It goes along the crosshair: where the
 * aim ray meets the ground if that is within `smokeThrowRange`, else the full range straight out. Aiming
 * at the ground near you drops it at your feet. With no aim it goes along the facing.
 */
export function smokeLanding(map: MapDef, feet: Vec3, face: { faceX: number; faceZ: number }, input: Pick<PlayerInput, "aimX" | "aimY" | "aimZ">): Vec3 {
  let dx = input.aimX;
  let dz = input.aimZ;
  let dy = input.aimY;
  if (Math.hypot(dx, dy, dz) < 1e-6) {
    dx = face.faceX;
    dz = face.faceZ;
    dy = 0;
  }
  const flat = Math.hypot(dx, dz);
  let reach: number = TUNING.smokeThrowRange;
  if (flat < 1e-6) reach = 0; // straight up or down: at the feet
  else if (dy < -1e-6) reach = Math.min(reach, (TUNING.aimOriginHeight * flat) / -dy);
  const x = feet.x + (flat < 1e-6 ? 0 : (dx / flat) * reach);
  const z = feet.z + (flat < 1e-6 ? 0 : (dz / flat) * reach);
  // On the ground there, but never below the thrower's feet by a ledge's worth: stay on the level they stand on or lower.
  return { x, y: Math.min(groundHeight(map, x, z), feet.y), z };
}

/** Whether a point is inside a cloud (a cylinder standing on the ground). */
export function inCloud(c: Vec3, p: Vec3): boolean {
  return Math.hypot(p.x - c.x, p.z - c.z) <= TUNING.smokeRadius && p.y >= c.y - 1 && p.y <= c.y + TUNING.smokeHeight;
}

/** Whether a point is inside any cloud. */
export function inSmoke(clouds: readonly Vec3[], p: Vec3): boolean {
  return clouds.some((c) => inCloud(c, p));
}

/**
 * Whether `viewer` cannot see `target` because of smoke: the target is in smoke and the viewer is not in
 * a cloud with them. Someone inside the same cloud sees normally.
 */
export function hiddenBySmoke(clouds: readonly Vec3[], viewer: Vec3, target: Vec3): boolean {
  let inAny = false;
  for (const c of clouds) {
    if (!inCloud(c, target)) continue;
    if (inCloud(c, viewer)) return false;
    inAny = true;
  }
  return inAny;
}
