import * as THREE from "three";
import { COURSE_BUTTON } from "@catchme/shared";
import { toonGradient } from "./toon";
import { BUTTON_DOWN_SECONDS, CONFETTI_CAPACITY, ConfettiField, buttonPress, confettiCount } from "./confetti";
import type { Quality } from "./settings/settings";

const HEIGHT = 0.35;
const PIECE = new THREE.BoxGeometry(0.16, 0.02, 0.1);

/**
 * The course's finish button: a big round red button in a ring on the top platform that sinks when
 * pressed, with a burst of confetti above it in the presser's color. All client-side: the server only
 * says who pressed it.
 */
export class CourseButtonView {
  readonly root = new THREE.Group();
  private readonly cap: THREE.Mesh;
  private readonly field = new ConfettiField();
  private readonly pieces: THREE.InstancedMesh;
  private readonly colors: THREE.Color[] = Array.from({ length: CONFETTI_CAPACITY }, () => new THREE.Color(0xffffff));
  private readonly tmp = new THREE.Object3D();
  private left = 0;

  constructor(scene: THREE.Scene) {
    const toon = (color: number) => new THREE.MeshToonMaterial({ color, gradientMap: toonGradient() });
    const r = COURSE_BUTTON.radius;
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.25, r + 0.3, 0.12, 32), toon(0xf5f0e0));
    ring.position.y = 0.06;
    this.cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.85, r * 0.9, HEIGHT, 32), toon(0xe63946));
    this.root.add(ring, this.cap);
    this.root.position.set(COURSE_BUTTON.x, COURSE_BUTTON.y, COURSE_BUTTON.z);
    scene.add(this.root);
    this.pieces = new THREE.InstancedMesh(PIECE, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), CONFETTI_CAPACITY);
    this.pieces.frustumCulled = false;
    this.pieces.count = 0;
    scene.add(this.pieces);
  }

  /** Someone pressed the button: sink it and throw confetti in `color`. */
  press(color: string, reducedMotion: boolean, quality: Quality) {
    this.left = BUTTON_DOWN_SECONDS;
    const base = new THREE.Color(color);
    const count = confettiCount(reducedMotion, quality);
    const slots = this.field.burst(COURSE_BUTTON.x, COURSE_BUTTON.y + 1, COURSE_BUTTON.z, count, reducedMotion ? 0.6 : 1);
    // The presser's color, with a little shade variety.
    for (const i of slots) this.colors[i]!.copy(base).offsetHSL(0, 0, (Math.random() - 0.5) * 0.3);
  }

  /** Visible only in the lobby room, the same as the rest of the course. */
  update(dt: number, visible: boolean) {
    this.root.visible = visible;
    // Confetti lives straight in the scene (it flies past the button), so it follows the course out of sight:
    // a burst just before a round starts must not keep falling on the round map.
    this.pieces.visible = visible;
    if (!visible) this.field.clear();
    this.left = Math.max(0, this.left - dt);
    this.cap.position.y = HEIGHT / 2 + 0.12 - buttonPress(this.left) * 0.2;
    this.field.update(dt);
    let n = 0;
    this.field.pieces.forEach((p, i) => {
      if (!p.active) return;
      this.tmp.position.set(p.x, p.y, p.z);
      this.tmp.rotation.set(p.spin, p.spin * 0.7, p.spin * 1.3);
      this.tmp.updateMatrix();
      this.pieces.setMatrixAt(n, this.tmp.matrix);
      this.pieces.setColorAt(n, this.colors[i]!);
      n++;
    });
    this.pieces.count = n;
    this.pieces.instanceMatrix.needsUpdate = true;
    if (this.pieces.instanceColor) this.pieces.instanceColor.needsUpdate = true;
  }
}
