import * as THREE from "three";
import type { Hat } from "@catchme/shared";
import type { Pose } from "./pose";

const SKIN = 0xf1c9a5;
const CHASER_RED = 0xff2200;
const HIPS = 0.8;

/** A low-poly player: boxy body, limbs on pivots, optional hat and chaser highlight. Origin is at the feet. */
export class Character {
  readonly root = new THREE.Group();
  private readonly tilt = new THREE.Group(); // knock-down and dive lean pivot, at the hips
  private readonly legL: THREE.Group;
  private readonly legR: THREE.Group;
  private readonly armL: THREE.Group;
  private readonly armR: THREE.Group;
  private readonly materials: THREE.MeshStandardMaterial[] = [];
  private readonly outline = new THREE.Group();
  private readonly halo: THREE.Mesh;
  private lie = 0;

  constructor(color: string, hat: Hat) {
    const suit = this.mat(new THREE.Color(color));
    const skin = this.mat(new THREE.Color(SKIN));

    // The tilt group's origin is the hips, HIPS above the feet; everything below is in hip space.
    const TORSO = new THREE.BoxGeometry(0.8, 0.8, 0.45);
    const HEAD = new THREE.BoxGeometry(0.5, 0.5, 0.5);
    const torso = new THREE.Mesh(TORSO, suit);
    torso.position.y = 0.4;
    const head = new THREE.Mesh(HEAD, skin);
    head.position.y = 1.05;
    const eyes = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.08, 0.05), new THREE.MeshBasicMaterial({ color: 0x222222 }));
    eyes.position.set(0, 1.1, -0.26);

    this.legL = this.limb(suit, HIPS, 0.22);
    this.legR = this.limb(suit, HIPS, 0.22);
    this.legL.position.set(0.2, 0, 0);
    this.legR.position.set(-0.2, 0, 0);
    this.armL = this.limb(skin, 0.7, 0.18);
    this.armR = this.limb(skin, 0.7, 0.18);
    this.armL.position.set(0.52, 0.75, 0);
    this.armR.position.set(-0.52, 0.75, 0);
    this.tilt.position.y = HIPS;
    this.tilt.add(torso, head, eyes, this.legL, this.legR, this.armL, this.armR);

    const hatMesh = this.buildHat(hat);
    if (hatMesh) {
      hatMesh.position.y = 1.3;
      this.tilt.add(hatMesh);
    }

    // Chaser highlight: back-face red shell around the body (an outline) plus a glowing ground ring.
    const shellMat = new THREE.MeshBasicMaterial({ color: CHASER_RED, side: THREE.BackSide });
    const shellTorso = new THREE.Mesh(TORSO, shellMat);
    shellTorso.position.copy(torso.position);
    const shellHead = new THREE.Mesh(HEAD, shellMat);
    shellHead.position.copy(head.position);
    this.outline.add(shellTorso, shellHead);
    this.outline.scale.setScalar(1.12);
    this.outline.visible = false;
    this.tilt.add(this.outline);

    this.halo = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1.3, 32),
      new THREE.MeshBasicMaterial({ color: CHASER_RED, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.halo.rotation.x = -Math.PI / 2;
    this.halo.position.y = 0.05;
    this.halo.visible = false;

    this.root.add(this.tilt, this.halo);
  }

  setChaser(on: boolean) {
    this.outline.visible = on;
    this.halo.visible = on;
    for (const m of this.materials) m.emissive.setHex(on ? 0x661100 : 0x000000);
    this.root.scale.setScalar(on ? 1.2 : 1);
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
    this.tilt.rotation.x = -p.pitch + this.lie * (Math.PI / 2);
    this.tilt.position.y = HIPS + p.bob - this.lie * 0.5 - (p.pitch > 1 ? 0.4 : 0);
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
    const m = new THREE.MeshStandardMaterial({ color, flatShading: true });
    this.materials.push(m);
    return m;
  }

  /** A box hanging below a pivot at its top, so rotating the pivot swings the limb. */
  private limb(mat: THREE.Material, length: number, width: number) {
    const pivot = new THREE.Group();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, length, width), mat);
    mesh.position.y = -length / 2;
    pivot.add(mesh);
    return pivot;
  }

  private buildHat(hat: Hat): THREE.Object3D | null {
    const hatMat = (c: number) => this.mat(new THREE.Color(c));
    const g = new THREE.Group();
    switch (hat) {
      case "cap": {
        g.add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.2, 0.6), hatMat(0x2255cc)));
        const brim = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.05, 0.3), hatMat(0x2255cc));
        brim.position.set(0, -0.08, -0.4);
        g.add(brim);
        break;
      }
      case "tophat": {
        const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.5, 8), hatMat(0x222222));
        crown.position.y = 0.25;
        g.add(crown, new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 8), hatMat(0x222222)));
        break;
      }
      case "crown": {
        const m = hatMat(0xffcc00);
        g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.2, 5), m));
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2;
          const spike = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 4), m);
          spike.position.set(Math.cos(a) * 0.27, 0.2, Math.sin(a) * 0.27);
          g.add(spike);
        }
        break;
      }
      case "party": {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.6, 8), hatMat(0xff66cc));
        cone.position.y = 0.3;
        g.add(cone);
        break;
      }
      default:
        return null;
    }
    return g;
  }
}
