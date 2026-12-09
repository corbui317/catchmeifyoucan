import * as THREE from "three";
import type { Hat } from "@catchme/shared";
import type { Pose } from "./pose";
import type { CharacterVisual } from "./character-provider";

const SKIN = 0xf1c9a5;
const CHASER_RED = 0xff2200;
const OUTLINE = 0x1a1a24;
const HIPS = 0.3;
/** Uniform size of the whole model. Tuned so every pose (except knock-down) fits inside the collision circle. */
export const MODEL_SCALE = 0.56;

let toonGradient: THREE.DataTexture | null = null;
/** Three hard light bands: the "toon" look. Shared by every cartoon material. */
function gradient() {
  if (!toonGradient) {
    toonGradient = new THREE.DataTexture(new Uint8Array([90, 170, 255]), 3, 1, THREE.RedFormat);
    toonGradient.minFilter = toonGradient.magFilter = THREE.NearestFilter;
    toonGradient.needsUpdate = true;
  }
  return toonGradient;
}

/** The default, code-built player: a bean body, big round head, big eyes and stubby rounded limbs. Origin is at the feet. */
export class CartoonCharacter implements CharacterVisual {
  readonly root = new THREE.Group();
  private readonly tilt = new THREE.Group(); // knock-down and dive lean pivot, at the hips
  private readonly legL: THREE.Group;
  private readonly legR: THREE.Group;
  private readonly armL: THREE.Group;
  private readonly armR: THREE.Group;
  private readonly materials: THREE.MeshToonMaterial[] = [];
  private readonly outlineMats: THREE.MeshBasicMaterial[] = [];
  private readonly halo: THREE.Mesh;
  private lie = 0;

  constructor(color: string, hat: Hat) {
    const suit = this.mat(new THREE.Color(color));
    const skin = this.mat(new THREE.Color(SKIN));

    // The tilt group's origin is the hips, HIPS above the feet; everything below is in hip space.
    const body = this.part(new THREE.SphereGeometry(1, 20, 14), suit, [0.2, 0.26, 0.2]);
    body.position.y = 0.2;
    const head = this.part(new THREE.SphereGeometry(1, 24, 16), skin, [0.27, 0.25, 0.25]);
    head.position.y = 0.6;
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const pupil = new THREE.MeshBasicMaterial({ color: 0x111111 });
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), white);
      eye.position.set(sx * 0.1, 0.64, -0.2);
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), pupil);
      p.position.set(sx * 0.1, 0.64, -0.275);
      this.tilt.add(eye, p);
    }

    this.legL = this.limb(suit, HIPS, 0.075);
    this.legR = this.limb(suit, HIPS, 0.075);
    this.legL.position.set(0.1, 0, 0);
    this.legR.position.set(-0.1, 0, 0);
    this.armL = this.limb(skin, 0.28, 0.065);
    this.armR = this.limb(skin, 0.28, 0.065);
    this.armL.position.set(0.25, 0.3, 0);
    this.armR.position.set(-0.25, 0.3, 0);
    this.tilt.position.y = HIPS;
    this.tilt.add(body, head, this.legL, this.legR, this.armL, this.armR);

    const hatMesh = this.buildHat(hat);
    if (hatMesh) {
      hatMesh.position.y = 0.8;
      hatMesh.scale.setScalar(0.7);
      this.tilt.add(hatMesh);
    }
    this.tilt.scale.setScalar(MODEL_SCALE);
    this.tilt.position.y = HIPS * MODEL_SCALE;

    // Chaser highlight: a red outline plus a glowing ground ring (kept inside the collision circle).
    this.halo = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.47, 32),
      new THREE.MeshBasicMaterial({ color: CHASER_RED, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.halo.rotation.x = -Math.PI / 2;
    this.halo.position.y = 0.05;
    this.halo.visible = false;

    this.root.add(this.tilt, this.halo);
  }

  setChaser(on: boolean) {
    this.halo.visible = on;
    for (const m of this.materials) m.emissive.setHex(on ? 0x661100 : 0x000000);
    for (const m of this.outlineMats) m.color.setHex(on ? CHASER_RED : OUTLINE);
  }

  /** `dt` smooths the knock-down so the fall isn't a snap. */
  applyPose(p: Pose, yaw: number, dt: number) {
    this.lie += (p.lie - this.lie) * Math.min(1, dt * 10);
    this.root.rotation.y = yaw;
    this.legL.rotation.x = p.legL;
    this.legR.rotation.x = p.legR;
    this.armL.rotation.x = p.armL;
    this.armR.rotation.x = p.armR;
    // Facing is -z; positive x rotation tips the top toward +z, so negate for forward lean / falling back.
    const pitch = -p.pitch + this.lie * (Math.PI / 2);
    this.tilt.rotation.x = pitch;
    const k = MODEL_SCALE;
    this.tilt.position.y = (HIPS + p.bob - this.lie * 0.2 - (p.pitch > 1 ? 0.12 : 0)) * k;
    // Diving lays the long body flat: slide it back so its middle, not its hips, sits over the collision circle.
    this.tilt.position.z = Math.sin(Math.min(1, Math.abs(p.pitch) / (Math.PI / 2)) * (Math.PI / 2)) * 0.3 * k;
    this.halo.rotation.z += dt * 2;
  }

  dispose() {
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material as THREE.Material | undefined;
      mat?.dispose();
    });
  }

  private mat(color: THREE.Color) {
    const m = new THREE.MeshToonMaterial({ color, gradientMap: gradient() });
    this.materials.push(m);
    return m;
  }

  /** A toon-shaded mesh with an inverted-hull outline child. */
  private part(geo: THREE.BufferGeometry, mat: THREE.Material, scale: [number, number, number] = [1, 1, 1]) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.scale.set(...scale);
    mesh.add(this.outlineOf(geo));
    this.tilt.add(mesh);
    return mesh;
  }

  private outlineOf(geo: THREE.BufferGeometry, grow = 1.1) {
    const m = new THREE.MeshBasicMaterial({ color: OUTLINE, side: THREE.BackSide });
    this.outlineMats.push(m);
    const o = new THREE.Mesh(geo, m);
    o.scale.setScalar(grow);
    return o;
  }

  /** A rounded capsule hanging below a pivot at its top, so rotating the pivot swings the limb. */
  private limb(mat: THREE.Material, length: number, radius: number) {
    const pivot = new THREE.Group();
    const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, length - radius * 2, 6, 12), mat);
    mesh.position.y = -length / 2;
    mesh.add(this.outlineOf(mesh.geometry, 1.18));
    pivot.add(mesh);
    return pivot;
  }

  private buildHat(hat: Hat): THREE.Object3D | null {
    const hatMat = (c: number) => this.mat(new THREE.Color(c));
    const g = new THREE.Group();
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, scale?: [number, number, number]) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      if (scale) m.scale.set(...scale);
      m.add(this.outlineOf(geo, 1.12));
      g.add(m);
    };
    switch (hat) {
      case "cap": {
        const blue = hatMat(0x2255cc);
        add(new THREE.SphereGeometry(0.3, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), blue);
        add(new THREE.CapsuleGeometry(0.05, 0.3, 4, 8), blue, 0, 0.02, -0.34, [1, 0.5, 1]);
        g.children[1]!.rotation.z = Math.PI / 2;
        break;
      }
      case "tophat": {
        const black = hatMat(0x222222);
        add(new THREE.CylinderGeometry(0.22, 0.24, 0.3, 16), black, 0, 0.15);
        add(new THREE.CylinderGeometry(0.4, 0.4, 0.06, 20), black, 0, 0.02);
        break;
      }
      case "crown": {
        const gold = hatMat(0xffcc00);
        add(new THREE.CylinderGeometry(0.28, 0.28, 0.18, 16), gold, 0, 0.09);
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2;
          add(new THREE.SphereGeometry(0.075, 10, 8), gold, Math.cos(a) * 0.26, 0.22, Math.sin(a) * 0.26);
        }
        break;
      }
      case "party": {
        add(new THREE.ConeGeometry(0.25, 0.42, 16), hatMat(0xff66cc), 0, 0.21);
        add(new THREE.SphereGeometry(0.06, 10, 8), hatMat(0xffee55), 0, 0.44);
        break;
      }
      default:
        return null;
    }
    return g;
  }
}
