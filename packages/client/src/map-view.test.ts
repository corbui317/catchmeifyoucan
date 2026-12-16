import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { MAP_1, MAP_2, coverBounds, groundHeight, type MapDef } from "@catchme/shared";
import { buildMapMeshes, CAMERA_FAR, disposeMapMeshes, pieceSpans, type MapVisualProvider } from "./map-view";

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

/** The top-level object of each Map 2 cover piece (a mesh, or a group of spans when it has an opening). */
function coverObjects(): THREE.Object3D[] {
  return buildMapMeshes(MAP_2).children.slice(MAP_2.rings.length, MAP_2.rings.length + MAP_2.cover!.length);
}

describe("map visuals", () => {
  it("builds toon-shaded outlined meshes from any map data", () => {
    for (const map of [MAP_1, tiny]) {
      const all = meshes(buildMapMeshes(map));
      const toon = all.filter((m) => m.material instanceof THREE.MeshToonMaterial);
      // A wall with an opening is a solid piece on each side plus a lintel over the gap.
      const wallMeshes = map.walls.reduce((n, w) => n + (w.openings?.length ? 2 * w.openings.length + 1 : 1), 0);
      expect(toon.length).toBe(map.rings.length + map.ramps.length + wallMeshes + (map.border ? 1 : 0));
      // every toon mesh carries a back-face outline hull
      for (const m of toon) {
        expect(m.children.some((c) => c instanceof THREE.Mesh && (c.material as THREE.Material).side === THREE.BackSide)).toBe(true);
      }
    }
  });

  it("renders every Map 2 piece of cover, terrace and the border in the cartoon style", () => {
    const toon = meshes(buildMapMeshes({ ...MAP_2, ladders: [] })).filter((m) => m.material instanceof THREE.MeshToonMaterial);
    // A piece with one opening is two solid pieces and a lintel.
    const coverMeshes = MAP_2.cover!.reduce((n, c) => n + (c.openings?.length ? 2 * c.openings.length + 1 : 1), 0);
    expect(toon.length).toBe(MAP_2.rings.length + coverMeshes + 1);
    for (const m of toon) {
      expect(m.children.some((c) => c instanceof THREE.Mesh && (c.material as THREE.Material).side === THREE.BackSide)).toBe(true);
      const pos = (m.geometry as THREE.BufferGeometry).getAttribute("position");
      expect(pos.count).toBeGreaterThan(0);
      // One expect per mesh, not per vertex: thousands of expect calls pushed this test past the 5 s timeout on CI.
      let firstBad = -1;
      for (let i = 0; i < pos.count && firstBad < 0; i++) if (!Number.isFinite(pos.getX(i) + pos.getY(i) + pos.getZ(i))) firstBad = i;
      expect(firstBad).toBe(-1);
    }
  });

  it("puts each cover piece's mesh where its collider is", () => {
    const coverMeshes = coverObjects();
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
    const coverMeshes = coverObjects();
    MAP_2.cover!.forEach((c, i) => {
      const at = coverBounds(c);
      const top = groundHeight(MAP_2, at.x, at.z) + c.height;
      // The highest point of the piece's own geometry (not its outline hulls).
      const box = new THREE.Box3();
      coverMeshes[i]!.updateMatrixWorld(true);
      coverMeshes[i]!.traverse((o) => {
        if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshToonMaterial) {
          box.union(new THREE.Box3().setFromBufferAttribute(o.geometry.getAttribute("position") as THREE.BufferAttribute).applyMatrix4(o.matrixWorld));
        }
      });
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

describe("openings", () => {
  const gap = { from: -1, to: 1, clearance: 1 };
  it("cuts a piece into solid ends and a lintel over the gap", () => {
    expect(pieceSpans(-3, 3, [gap])).toEqual([
      { from: -3, to: -1, clearance: null },
      { from: -1, to: 1, clearance: 1 },
      { from: 1, to: 3, clearance: null },
    ]);
  });
  it("clips a gap at the end of a piece and leaves a piece without gaps whole", () => {
    expect(pieceSpans(-3, 3, [{ from: 2, to: 5, clearance: 1 }])).toEqual([
      { from: -3, to: 2, clearance: null },
      { from: 2, to: 3, clearance: 1 },
    ]);
    expect(pieceSpans(-3, 3, [])).toEqual([{ from: -3, to: 3, clearance: null }]);
  });
  it("renders a lintel over every opening of Map 2 and Map 1", () => {
    for (const map of [MAP_1, MAP_2]) {
      const gaps = map.walls.filter((w) => w.openings?.length).length + (map.cover ?? []).filter((c) => c.openings?.length).length;
      expect(gaps).toBeGreaterThan(0);
      const plain = { ...map, walls: map.walls.map((w) => ({ ...w, openings: undefined })), cover: (map.cover ?? []).map((c) => ({ ...c, openings: undefined })) } as MapDef;
      // Each opening splits its piece in three (two solid ends and a lintel): two extra meshes.
      expect(meshes(buildMapMeshes(map)).length - meshes(buildMapMeshes(plain)).length).toBe(gaps * 2 * 2);
    }
  });
});

describe("ladder meshes", () => {
  it("builds a rail-and-rung ladder at each of Map 2's ladders, standing on its foot", () => {
    // Build each map once: a Map 2 build is the slow part of this test.
    const withLaddersMap = buildMapMeshes(MAP_2);
    const withoutMap = buildMapMeshes({ ...MAP_2, ladders: [] });
    const withLadders = new THREE.Box3().setFromObject(withLaddersMap);
    const without = new THREE.Box3().setFromObject(withoutMap);
    expect(without.max.y).toBeLessThanOrEqual(withLadders.max.y);
    const countWith = meshes(withLaddersMap).length;
    const countWithout = meshes(withoutMap).length;
    expect(countWith).toBeGreaterThan(countWithout + MAP_2.ladders!.length * 4);
  });
});
