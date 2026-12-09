import { describe, expect, it } from "vitest";
import { boxBlocker, clampCameraDistance, inflate, rayBoxDistance, type Box } from "./collision";
import { CAMERA_RADIUS, OrbitCamera } from "./orbit";

const wall: Box = { min: { x: -5, y: 0, z: 3 }, max: { x: 5, y: 4, z: 4 } };
const origin = { x: 0, y: 1.5, z: 0 };

describe("ray vs box", () => {
  it("hits a box in front and misses one behind or beside", () => {
    expect(rayBoxDistance(origin, { x: 0, y: 0, z: 1 }, wall, 10)).toBeCloseTo(3);
    expect(rayBoxDistance(origin, { x: 0, y: 0, z: -1 }, wall, 10)).toBeNull();
    expect(rayBoxDistance(origin, { x: 1, y: 0, z: 0 }, wall, 10)).toBeNull();
  });
  it("ignores hits beyond max distance", () => {
    expect(rayBoxDistance(origin, { x: 0, y: 0, z: 1 }, wall, 2)).toBeNull();
  });
});

describe("clampCameraDistance", () => {
  it("keeps the desired distance with clear space", () => {
    expect(clampCameraDistance(origin, { x: 0, y: 0, z: -1 }, 7, [boxBlocker(wall)], 0.4)).toBe(7);
  });
  it("pulls in short of a wall by the camera radius", () => {
    expect(clampCameraDistance(origin, { x: 0, y: 0, z: 1 }, 7, [boxBlocker(wall)], 0.4)).toBeCloseTo(2.6);
  });
  it("stops at the wall even when it is closer than the camera radius", () => {
    const close: Box = { min: { x: -1, y: 0, z: 0.1 }, max: { x: 1, y: 4, z: 1 } };
    expect(clampCameraDistance(origin, { x: 0, y: 0, z: 1 }, 7, [boxBlocker(close)], 0.4)).toBeCloseTo(0);
  });
});

describe("OrbitCamera", () => {
  it("never places the camera inside a wall when backed against it, at any yaw", () => {
    const cam = new OrbitCamera();
    cam.colliders = [boxBlocker(wall)];
    const target = { x: 0, y: 0, z: 2.5 };
    const grown = inflate(wall, CAMERA_RADIUS - 1e-6);
    for (let yaw = 0; yaw < Math.PI * 2; yaw += 0.1) {
      for (const pitch of [-0.2, 0.1, 0.45, 1.3]) {
        cam.yaw = yaw;
        cam.pitch = pitch;
        const p = cam.position(target);
        const inside =
          p.x > grown.min.x && p.x < grown.max.x && p.y > grown.min.y && p.y < grown.max.y && p.z > grown.min.z && p.z < grown.max.z;
        expect(inside).toBe(false);
      }
    }
  });
  it("clamps pitch", () => {
    const cam = new OrbitCamera();
    cam.look(0, 100);
    expect(cam.pitch).toBeLessThan(1.4);
    cam.look(0, -100);
    expect(cam.pitch).toBeGreaterThan(-0.3);
  });
  it("turns camera-relative movement into world movement", () => {
    const cam = new OrbitCamera();
    const f = cam.toWorld(0, -1);
    expect(f.x).toBeCloseTo(0);
    expect(f.z).toBeCloseTo(-1);
    cam.yaw = Math.PI / 2;
    const w = cam.toWorld(0, -1);
    expect(w.x).toBeCloseTo(-1);
    expect(w.z).toBeCloseTo(0);
  });
});
