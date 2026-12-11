import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { HATS, PLAYER_RADIUS } from "@catchme/shared";
import { computePose, type PoseInput } from "./pose";
import { GltfCharacter, createCharacter, installGltfCharacter, setCharacterProvider, codeBuiltCharacter } from "./character-provider";
import { CHARACTER_HEIGHT } from "./character";

/** Farthest any vertex gets from the character's origin, seen from above. */
function plan(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  let max = 0;
  const v = new THREE.Vector3();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const pos = m.geometry.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      max = Math.max(max, Math.hypot(v.x, v.z));
    }
  });
  return max;
}

/** Highest point of the meshes actually drawn (an object counts only if it and its ancestors are visible). */
function visibleTop(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const walk = (o: THREE.Object3D) => {
    if (!o.visible) return;
    if ((o as THREE.Mesh).isMesh) box.union(new THREE.Box3().setFromObject(o, true));
    o.children.forEach(walk);
  };
  walk(root);
  return box.max.y;
}

const base: PoseInput = { speed: 0, airborne: false, dive: 0, slide: 0, caught: false, phase: 0 };
const poses: [string, PoseInput][] = [
  ["idle", base],
  ["jump", { ...base, airborne: true }],
  ["dive lunge", { ...base, dive: 1 }],
  ["dive ground", { ...base, dive: 2 }],
  ["slide", { ...base, slide: 1, speed: 9.6 }],
  ...[0, 0.8, 1.6, 2.4, 3.2, 4, 4.8, 5.6].map((phase): [string, PoseInput] => [`run ${phase}`, { ...base, speed: 8, phase }]),
];

describe("cartoon character", () => {
  for (const hat of HATS) {
    for (const chaser of [false, true]) {
      it(`stays inside the collision circle in every pose (hat ${hat}, chaser ${chaser})`, () => {
        const c = createCharacter("#3366ff", hat);
        c.setChaser(chaser);
        for (const [name, input] of poses) {
          for (const yaw of [0, 1.3]) {
            c.applyPose(computePose(input), yaw, 1);
            expect(plan(c.root), `${name} yaw ${yaw}`).toBeLessThanOrEqual(PLAYER_RADIUS);
          }
        }
      });
    }
  }

  it("falls back to the code-built model when no glTF file is present", async () => {
    const real = globalThis.fetch;
    globalThis.fetch = (async () => new Response("<html></html>", { headers: { "content-type": "text/html" } })) as typeof fetch;
    try {
      expect(await installGltfCharacter("/models/none.glb")).toBe(false);
      expect(createCharacter("#fff", "none").root.children.length).toBeGreaterThan(0);
    } finally {
      globalThis.fetch = real;
      setCharacterProvider(codeBuiltCharacter);
    }
  });

  it("shows the chaser marker above the head only on the chaser", () => {
    const c = createCharacter("#3366ff", "tophat");
    const highest = () => visibleTop(c.root);
    c.applyPose(computePose(base), 0, 1);
    const plain = highest();
    c.setChaser(true);
    expect(highest()).toBeGreaterThan(plain + 0.15);
    expect(highest()).toBeGreaterThan(CHARACTER_HEIGHT);
  });
});

describe("glTF character", () => {
  const scene = () => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.7, 0.6), new THREE.MeshStandardMaterial());
    body.name = "body";
    body.position.y = 0.35;
    g.add(body);
    return g;
  };
  const count = (root: THREE.Object3D) => {
    let n = 0;
    root.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.visible) n++; });
    return n;
  };

  it("wears the player's hat on top of the model", () => {
    const bare = new GltfCharacter(scene(), "#ff0000", "none");
    const capped = new GltfCharacter(scene(), "#ff0000", "crown");
    expect(count(capped.root)).toBeGreaterThan(count(bare.root));
    capped.root.updateMatrixWorld(true);
    expect(new THREE.Box3().setFromObject(capped.root, true).max.y).toBeGreaterThan(0.7);
  });

  it("gets the chaser ring and marker, not just a tint", () => {
    const c = new GltfCharacter(scene(), "#ff0000", "none");
    const before = visibleTop(c.root);
    c.setChaser(true);
    c.applyPose(computePose(base), 0, 0.1);
    expect(visibleTop(c.root)).toBeGreaterThan(before + 0.15);
  });
});
