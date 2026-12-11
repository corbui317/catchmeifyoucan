import * as THREE from "three";
import { TUNING, type Vec3 } from "@catchme/shared";

/** How long a cloud takes to swell at the start and to thin out at the end (seconds). */
const FADE = 0.6;
const PUFFS = 9;

/** The soft white puffs that make up one cloud, laid out once from the cloud's index so every client sees the same shape. */
function layout(): Array<{ x: number; y: number; z: number; r: number }> {
  const out = [];
  for (let i = 0; i < PUFFS; i++) {
    const a = i * 2.4;
    const d = i === 0 ? 0 : TUNING.smokeRadius * (0.35 + 0.45 * ((i * 37) % 10) / 10);
    out.push({ x: Math.cos(a) * d, y: 0.9 + ((i * 53) % 10) / 10 * 1.6, z: Math.sin(a) * d, r: 1.1 + ((i * 29) % 10) / 10 * 0.7 });
  }
  return out;
}
const PUFF_LAYOUT = layout();

/** Draws the replicated smoke clouds as clusters of translucent spheres. */
export class SmokeView {
  private readonly groups: THREE.Group[] = [];
  private readonly geo = new THREE.SphereGeometry(1, 12, 10);
  private readonly mat = new THREE.MeshBasicMaterial({ color: 0xe8e8ee, transparent: true, opacity: 0.8, depthWrite: false });

  constructor(private scene: THREE.Scene) {}

  /** Match the drawn clouds to `clouds` (position and seconds left). Call every frame. */
  update(clouds: ReadonlyArray<Vec3 & { left: number }>, time: number) {
    while (this.groups.length < clouds.length) {
      const g = new THREE.Group();
      for (const p of PUFF_LAYOUT) {
        const m = new THREE.Mesh(this.geo, this.mat);
        m.position.set(p.x, p.y, p.z);
        m.userData.r = p.r;
        g.add(m);
      }
      this.scene.add(g);
      this.groups.push(g);
    }
    this.groups.forEach((g, i) => {
      const c = clouds[i];
      g.visible = !!c;
      if (!c) return;
      g.position.set(c.x, c.y, c.z);
      const swell = Math.min(1, (TUNING.smokeSeconds - c.left) / FADE, c.left / FADE);
      const k = Math.max(0.05, swell);
      g.children.forEach((m, j) => m.scale.setScalar(m.userData.r * k * (1 + 0.04 * Math.sin(time * 2 + j))));
    });
  }

  dispose() {
    for (const g of this.groups) g.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
  }
}

/** The dotted arc shown while the throw button is held: from the hand to where the bomb will land. */
export class ThrowArc {
  private readonly line: THREE.Line;
  private readonly points: THREE.Vector3[] = Array.from({ length: 16 }, () => new THREE.Vector3());

  constructor(scene: THREE.Scene) {
    this.line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(this.points), new THREE.LineBasicMaterial({ color: 0xffffff }));
    this.line.visible = false;
    this.line.frustumCulled = false;
    scene.add(this.line);
  }

  /** Show the arc from `from` (hand height) to `to`, or hide it. */
  update(show: boolean, from: Vec3, to: Vec3) {
    this.line.visible = show;
    if (!show) return;
    const n = this.points.length;
    const peak = 1 + Math.hypot(to.x - from.x, to.z - from.z) * 0.25;
    this.points.forEach((p, i) => {
      const t = i / (n - 1);
      p.set(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t + 4 * peak * t * (1 - t), from.z + (to.z - from.z) * t);
    });
    this.line.geometry.setFromPoints(this.points);
  }
}
