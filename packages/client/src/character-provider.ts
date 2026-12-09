import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Hat } from "@catchme/shared";
import type { Pose } from "./pose";
import { CartoonCharacter } from "./character";

/**
 * What the game needs from a player's visual. Gameplay only ever calls these; it never reads geometry,
 * so any provider can be swapped in. `root` has its origin at the feet and faces -z.
 */
export interface CharacterVisual {
  readonly root: THREE.Object3D;
  setChaser(on: boolean): void;
  applyPose(pose: Pose, yaw: number, dt: number): void;
  dispose(): void;
}

export type CharacterProvider = (color: string, hat: Hat) => CharacterVisual;

/** The default provider: the model built in code. Also the fallback when no glTF file is present. */
export const codeBuiltCharacter: CharacterProvider = (color, hat) => new CartoonCharacter(color, hat);

let provider: CharacterProvider = codeBuiltCharacter;

export function setCharacterProvider(p: CharacterProvider) {
  provider = p;
}

/** The game asks here for a character, given the player's color and hat. */
export function createCharacter(color: string, hat: Hat): CharacterVisual {
  return provider(color, hat);
}

/**
 * Use a developer-added glTF/GLB (served from the client's `public/` folder) instead of the code-built model.
 * Resolves true if it was installed. If the file is missing or broken the code-built model stays: no gameplay change.
 */
export async function installGltfCharacter(url = "/models/character.glb"): Promise<boolean> {
  try {
    const res = await fetch(url);
    // Vite serves index.html for unknown paths, so a missing file can still answer 200.
    if (!res.ok || (res.headers.get("content-type") ?? "").includes("text/html")) return false;
    const gltf = await new GLTFLoader().parseAsync(await res.arrayBuffer(), "");
    setCharacterProvider((color) => new GltfCharacter(gltf.scene, color));
    return true;
  } catch {
    return false;
  }
}

/** Wraps a loaded glTF scene. Tints meshes named "body" with the player color; moves nodes named leg_l/leg_r/arm_l/arm_r if present. */
class GltfCharacter implements CharacterVisual {
  readonly root = new THREE.Group();
  private readonly model: THREE.Object3D;
  private readonly nodes: Record<string, THREE.Object3D | undefined>;
  private readonly tintable: THREE.MeshStandardMaterial[] = [];

  constructor(scene: THREE.Object3D, color: string) {
    this.model = scene.clone(true);
    this.model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && /body/i.test(m.name)) {
        m.material = (m.material as THREE.MeshStandardMaterial).clone();
        (m.material as THREE.MeshStandardMaterial).color.set(color);
        this.tintable.push(m.material as THREE.MeshStandardMaterial);
      }
    });
    this.nodes = {
      legL: this.model.getObjectByName("leg_l"),
      legR: this.model.getObjectByName("leg_r"),
      armL: this.model.getObjectByName("arm_l"),
      armR: this.model.getObjectByName("arm_r"),
    };
    this.root.add(this.model);
  }

  setChaser(on: boolean) {
    for (const m of this.tintable) m.emissive.setHex(on ? 0x661100 : 0x000000);
  }

  applyPose(p: Pose, yaw: number) {
    this.root.rotation.y = yaw;
    if (this.nodes.legL) this.nodes.legL.rotation.x = p.legL;
    if (this.nodes.legR) this.nodes.legR.rotation.x = p.legR;
    if (this.nodes.armL) this.nodes.armL.rotation.x = p.armL;
    if (this.nodes.armR) this.nodes.armR.rotation.x = p.armR;
    this.model.rotation.x = -p.pitch + p.lie * (Math.PI / 2);
  }

  dispose() {
    for (const m of this.tintable) m.dispose();
  }
}
