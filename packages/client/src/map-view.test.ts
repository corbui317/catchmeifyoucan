import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { MAP_1, type MapDef } from "@catchme/shared";
import { buildMapMeshes, CAMERA_FAR, type MapVisualProvider } from "./map-view";

const tiny: MapDef = {
  id: "tiny",
  name: "tiny",
  defaultRoundSeconds: 60,
  rings: [
    { innerRadius: 0, outerRadius: 5, y: 0 },
    { innerRadius: 5, outerRadius: 9, y: 1 },
  ],
  ramps: [{ x: 4, z: 0, angle: 0, length: 3, width: 2, lowY: 0, highY: 1 }],
  walls: [{ x: 0, z: 7, angle: 0, halfLength: 2, halfThickness: 0.5, height: 2 }],
  outerRadius: 9,
  runnerSpawnRadius: 8,
  chaserSpawn: { x: 0, z: 0 },
};

function meshes(root: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  root.traverse((o) => o instanceof THREE.Mesh && out.push(o));
  return out;
}

describe("map visuals", () => {
  it("builds toon-shaded outlined meshes from any map data", () => {
    for (const map of [MAP_1, tiny]) {
      const all = meshes(buildMapMeshes(map));
      const toon = all.filter((m) => m.material instanceof THREE.MeshToonMaterial);
      expect(toon.length).toBe(map.rings.length + map.ramps.length + map.walls.length + (map.border ? 1 : 0));
      // every toon mesh carries a back-face outline hull
      for (const m of toon) {
        expect(m.children.some((c) => c instanceof THREE.Mesh && (c.material as THREE.Material).side === THREE.BackSide)).toBe(true);
      }
    }
  });

  it("does not depend on Map 1 constants", () => {
    const all = meshes(buildMapMeshes(tiny)).filter((m) => m.material instanceof THREE.MeshToonMaterial);
    expect(all.length).toBe(4);
  });

  it("uses a far plane that covers a radius-120 map", () => {
    expect(CAMERA_FAR).toBeGreaterThanOrEqual(260);
  });

  it("lets a custom provider replace the visuals", () => {
    const marker = new THREE.Group();
    const provider: MapVisualProvider = { build: () => marker };
    expect(buildMapMeshes(MAP_1, provider)).toBe(marker);
  });
});
