import { PLAYER_SCALE } from "@catchme/shared";
import { clampCameraDistance, type Blocker, type Vec3 } from "./collision";

export const CAMERA_DISTANCE = 7 * PLAYER_SCALE;
export const CAMERA_RADIUS = 0.4;
const MIN_PITCH = -0.2;
export const MAX_PITCH = 1.3;

/** Orbit state driven by look deltas. Yaw 0 looks toward -z. Pure, no three.js dependency. */
export class OrbitCamera {
  yaw = 0;
  pitch = 0.45;
  distance = CAMERA_DISTANCE;
  /** Camera blockers of the current map (see `mapBlockers`). */
  colliders: Blocker[] = [];

  look(dx: number, dy: number) {
    this.yaw -= dx;
    this.pitch = Math.min(MAX_PITCH, Math.max(MIN_PITCH, this.pitch + dy));
  }

  /** Unit vector from the pivot toward the camera. */
  direction(): Vec3 {
    const c = Math.cos(this.pitch);
    return { x: Math.sin(this.yaw) * c, y: Math.sin(this.pitch), z: Math.cos(this.yaw) * c };
  }

  /** Camera position for a player at `target`, pulled in so it never clips into a collider. */
  position(target: Vec3): Vec3 {
    const pivot = { x: target.x, y: target.y + 1.5 * PLAYER_SCALE, z: target.z };
    const dir = this.direction();
    const d = clampCameraDistance(pivot, dir, this.distance, this.colliders, CAMERA_RADIUS);
    return { x: pivot.x + dir.x * d, y: pivot.y + dir.y * d, z: pivot.z + dir.z * d };
  }

  /** Rotate camera-relative movement (x right, z back) into world space. */
  toWorld(moveX: number, moveZ: number): { x: number; z: number } {
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    return { x: moveX * c + moveZ * s, z: -moveX * s + moveZ * c };
  }
}
