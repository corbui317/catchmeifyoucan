import * as THREE from "three";
import { PLAYER_SCALE, type Hat } from "@catchme/shared";
import type { Pose } from "./pose";
import type { CharacterVisual } from "./character-provider";
import { toonGradient } from "./toon";

const SKIN = 0xf1c9a5;
const CHASER_RED = 0xff2200;
const OUTLINE = 0x1a1a24;
const HIPS = 0.3;
/** Uniform size of the whole model. Tuned so every pose (except knock-down) fits inside the collision circle. */
export const MODEL_SCALE = 0.56 * PLAYER_SCALE;
/** Top of the head in model units (hips plus the head's center and radius), before scaling. */
const HEAD_TOP = HIPS + 0.6 + 0.25;
/** Height of the standing character above its feet, hat excluded, in world units. */
export const CHARACTER_HEIGHT = HEAD_TOP * MODEL_SCALE;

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
  private readonly cue = new ChaserCue(CHARACTER_HEIGHT);
  private lie = 0;
  private readonly pistol = buildPistol();
  private readonly canister = buildCanister();
  private readonly grappleGun = buildGrappleGun();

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
    // The held pistol hangs off the right hand, pointing forward (-z).
    this.pistol.position.set(0, -0.28, -0.05);
    this.pistol.visible = false;
    this.armR.add(this.pistol);
    this.canister.position.set(0, -0.3, 0);
    this.canister.visible = false;
    this.armR.add(this.canister);
    this.grappleGun.position.set(0, -0.28, -0.05);
    this.grappleGun.visible = false;
    this.armR.add(this.grappleGun);
    this.tilt.scale.setScalar(MODEL_SCALE);
    this.tilt.position.y = HIPS * MODEL_SCALE;

    // Chaser highlight: a red outline and tint, plus the shared ground ring and head marker.
    this.root.add(this.tilt, this.cue.root);
  }

  setChaser(on: boolean) {
    this.cue.visible = on;
    for (const m of this.materials) m.emissive.setHex(on ? 0x661100 : 0x000000);
    for (const m of this.outlineMats) m.color.setHex(on ? CHASER_RED : OUTLINE);
  }

  setHeldItem(item: string) {
    this.pistol.visible = item === "pistol";
    this.canister.visible = item === "smoke";
    this.grappleGun.visible = item === "grapple";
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
    this.tilt.position.z = Math.sign(p.pitch) * Math.sin(Math.min(1, Math.abs(p.pitch) / (Math.PI / 2)) * (Math.PI / 2)) * 0.3 * k;
    this.cue.update(dt);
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
    const m = new THREE.MeshToonMaterial({ color, gradientMap: toonGradient() });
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
    return buildHat(hat, (c) => this.mat(new THREE.Color(c)), (geo, grow) => this.outlineOf(geo, grow));
  }
}

/** A small smoke canister held in the hand, origin at its base (model units). */
export function buildCanister(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.2, 10), new THREE.MeshToonMaterial({ color: 0x8a8f9c, gradientMap: toonGradient() }));
  body.position.y = 0.1;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.07, 0.05, 10), new THREE.MeshToonMaterial({ color: 0xd94a3d, gradientMap: toonGradient() }));
  cap.position.y = 0.225;
  g.add(body, cap);
  return g;
}

/** A small toon pistol, origin at the grip, barrel pointing -z (model units). */
export function buildPistol(): THREE.Group {
  const g = new THREE.Group();
  const dark = new THREE.MeshToonMaterial({ color: 0x3b3f4a, gradientMap: toonGradient() });
  const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, 0.3), dark);
  barrel.position.set(0, 0.04, -0.12);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 0.08), dark);
  grip.position.set(0, -0.04, 0.0);
  grip.rotation.x = 0.25;
  g.add(barrel, grip);
  return g;
}

/** A small toon grapple launcher: a short tube with a hook at the muzzle, origin at the grip, pointing -z (model units). */
export function buildGrappleGun(): THREE.Group {
  const g = new THREE.Group();
  const dark = new THREE.MeshToonMaterial({ color: 0x3b3f4a, gradientMap: toonGradient() });
  const brass = new THREE.MeshToonMaterial({ color: 0xffb703, gradientMap: toonGradient() });
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.3, 8), dark);
  tube.rotation.x = Math.PI / 2;
  tube.position.set(0, 0.04, -0.12);
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.02, 6, 10, Math.PI * 1.5), brass);
  hook.position.set(0, 0.04, -0.3);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 0.08), dark);
  grip.position.set(0, -0.04, 0.0);
  grip.rotation.x = 0.25;
  g.add(tube, hook, grip);
  return g;
}

/**
 * A hat as a small group, origin at its base. `mat` makes a material from a color and `outline` an
 * outline hull for a geometry, so each character decides how its hats are shaded and recolored.
 */
export function buildHat(
  hat: Hat,
  mat: (color: number) => THREE.Material,
  outline: (geo: THREE.BufferGeometry, grow: number) => THREE.Object3D,
): THREE.Object3D | null {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, scale?: [number, number, number]) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    if (scale) mesh.scale.set(...scale);
    mesh.add(outline(geo, 1.12));
    g.add(mesh);
  };
  switch (hat) {
    case "cap": {
      const blue = mat(0x2255cc);
      add(new THREE.SphereGeometry(0.3, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), blue);
      add(new THREE.CapsuleGeometry(0.05, 0.3, 4, 8), blue, 0, 0.02, -0.34, [1, 0.5, 1]);
      g.children[1]!.rotation.z = Math.PI / 2;
      break;
    }
    case "tophat": {
      const black = mat(0x222222);
      add(new THREE.CylinderGeometry(0.22, 0.24, 0.3, 16), black, 0, 0.15);
      add(new THREE.CylinderGeometry(0.4, 0.4, 0.06, 20), black, 0, 0.02);
      break;
    }
    case "crown": {
      const gold = mat(0xffcc00);
      add(new THREE.CylinderGeometry(0.28, 0.28, 0.18, 16), gold, 0, 0.09);
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;
        add(new THREE.SphereGeometry(0.075, 10, 8), gold, Math.cos(a) * 0.26, 0.22, Math.sin(a) * 0.26);
      }
      break;
    }
    case "party": {
      add(new THREE.ConeGeometry(0.25, 0.42, 16), mat(0xff66cc), 0, 0.21);
      add(new THREE.SphereGeometry(0.06, 10, 8), mat(0xffee55), 0, 0.44);
      break;
    }
    default:
      return null;
  }
  return g;
}

/**
 * The chaser highlight every character carries: a spinning red ground ring (inside the collision circle)
 * and a bobbing red marker above the head, so the chaser reads at a glance even from across Map 2.
 */
export class ChaserCue {
  readonly root = new THREE.Group();
  private readonly halo: THREE.Mesh;
  private readonly marker: THREE.Mesh;
  private readonly markerY: number;
  private t = 0;

  /** `headTop` is the height of the top of the character (hat excluded) above its feet. */
  constructor(headTop: number) {
    const red = new THREE.MeshBasicMaterial({ color: CHASER_RED, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false });
    this.halo = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.47, 32), red);
    this.halo.rotation.x = -Math.PI / 2;
    this.halo.position.y = 0.05;
    // A point-down cone: the classic "it" marker.
    this.marker = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.26, 16), new THREE.MeshBasicMaterial({ color: CHASER_RED }));
    this.marker.rotation.x = Math.PI;
    this.marker.add(new THREE.Mesh(this.marker.geometry, new THREE.MeshBasicMaterial({ color: OUTLINE, side: THREE.BackSide })));
    this.marker.children[0]!.scale.setScalar(1.25);
    this.markerY = headTop + 0.45;
    this.marker.position.y = this.markerY;
    this.root.add(this.halo, this.marker);
    this.root.visible = false;
  }

  set visible(on: boolean) {
    this.root.visible = on;
  }

  /** Spin the ring and bob the marker. */
  update(dt: number) {
    this.t += dt;
    this.halo.rotation.z += dt * 2;
    this.marker.position.y = this.markerY + Math.sin(this.t * 4) * 0.06;
    this.marker.rotation.y += dt * 2;
  }
}
