import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { MAP_1, MAP_2, coverBounds, groundHeight, type MapDef } from "@catchme/shared";
import { buildMapMeshes, CAMERA_FAR, disposeMapMeshes, type MapVisualProvider } from "./map-view";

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

  it("renders every Map 2 piece of cover, terrace and the border in the cartoon style", () => {
    const toon = meshes(buildMapMeshes({ ...MAP_2, ladders: [] })).filter((m) => m.material instanceof THREE.MeshToonMaterial);
    expect(toon.length).toBe(MAP_2.rings.length + MAP_2.cover!.length + 1);
    for (const m of toon) {
      expect(m.children.some((c) => c instanceof THREE.Mesh && (c.material as THREE.Material).side === THREE.BackSide)).toBe(true);
      const pos = (m.geometry as THREE.BufferGeometry).getAttribute("position");
      expect(pos.count).toBeGreaterThan(0);
      for (let i = 0; i < pos.count; i++) expect(Number.isFinite(pos.getX(i) + pos.getY(i) + pos.getZ(i))).toBe(true);
    }
  });

  it("puts each cover piece's mesh where its collider is", () => {
    const toon = meshes(buildMapMeshes(MAP_2)).filter((m) => m.material instanceof THREE.MeshToonMaterial);
    const coverMeshes = toon.slice(MAP_2.rings.length, MAP_2.rings.length + MAP_2.cover!.length);
    MAP_2.cover!.forEach((c, i) => {
      const box = new THREE.Box3().setFromObject(coverMeshes[i]!);
      const [bx, bz] = c.kind === "arc" ? [c.cx + Math.cos((c.startAngle + c.endAngle) / 2) * c.radius, c.cz + Math.sin((c.startAngle + c.endAngle) / 2) * c.radius] : [c.x, c.z];
      expect(bx).toBeGreaterThanOrEqual(box.min.x - 0.5);
      expect(bx).toBeLessThanOrEqual(box.max.x + 0.5);
      expect(bz).toBeGreaterThanOrEqual(box.min.z - 0.5);
      expect(bz).toBeLessThanOrEqual(box.max.z + 0.5);
      expect(box.max.y).toBeGreaterThan(c.height - 1);
    });
  });

  it("draws every cover piece's top at its collision top, on every terrace", () => {
    const toon = meshes(buildMapMeshes(MAP_2)).filter((m) => m.material instanceof THREE.MeshToonMaterial);
    const coverMeshes = toon.slice(MAP_2.rings.length, MAP_2.rings.length + MAP_2.cover!.length);
    MAP_2.cover!.forEach((c, i) => {
      const at = coverBounds(c);
      const top = groundHeight(MAP_2, at.x, at.z) + c.height;
      coverMeshes[i]!.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromBufferAttribute(coverMeshes[i]!.geometry.getAttribute("position") as THREE.BufferAttribute)
        .applyMatrix4(coverMeshes[i]!.matrixWorld);
      expect(box.max.y, `${c.kind} ${i}`).toBeCloseTo(top, 1);
    });
  });

  it("frees every geometry and material when disposed", () => {
    const root = buildMapMeshes(MAP_1);
    const disposed = new Set<unknown>();
    const all = meshes(root);
    for (const m of all) {
      m.geometry.addEventListener("dispose", () => disposed.add(m.geometry));
      (m.material as THREE.Material).addEventListener("dispose", () => disposed.add(m.material));
    }
    disposeMapMeshes(root);
    for (const m of all) {
      expect(disposed.has(m.geometry)).toBe(true);
      if ((m.material as THREE.Material).side !== THREE.BackSide) expect(disposed.has(m.material)).toBe(true);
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

describe("ladder meshes", () => {
  it("builds a rail-and-rung ladder at each of Map 2's ladders, standing on its foot", () => {
    const withLadders = new THREE.Box3().setFromObject(buildMapMeshes(MAP_2));
    const without = new THREE.Box3().setFromObject(buildMapMeshes({ ...MAP_2, ladders: [] }));
    expect(without.max.y).toBeLessThanOrEqual(withLadders.max.y);
    const countWith = meshes(buildMapMeshes(MAP_2)).length;
    const countWithout = meshes(buildMapMeshes({ ...MAP_2, ladders: [] })).length;
    expect(countWith).toBeGreaterThan(countWithout + MAP_2.ladders!.length * 4);
  });
});
