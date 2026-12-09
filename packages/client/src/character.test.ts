import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { HATS, PLAYER_RADIUS } from "@catchme/shared";
import { computePose, type PoseInput } from "./pose";
import { createCharacter, installGltfCharacter, setCharacterProvider, codeBuiltCharacter } from "./character-provider";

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

const base: PoseInput = { speed: 0, airborne: false, dive: 0, caught: false, phase: 0 };
const poses: [string, PoseInput][] = [
  ["idle", base],
  ["jump", { ...base, airborne: true }],
  ["dive lunge", { ...base, dive: 1 }],
  ["dive ground", { ...base, dive: 2 }],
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
});
