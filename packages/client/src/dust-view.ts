import * as THREE from "three";
import { DUST_CAPACITY, DUST_INTERVAL, DustField, puffScale } from "./dust";

/** Renders a DustField as a fixed set of pooled meshes (one shared geometry and material). */
export class DustView {
  private readonly field = new DustField();
  private readonly meshes: THREE.Mesh[] = [];
  private readonly timers = new Map<string, number>();
  /** Off at Low quality: nothing new is emitted. */
  enabled = true;

  constructor(scene: THREE.Scene) {
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const mat = new THREE.MeshBasicMaterial({ color: 0xe8dcc4 });
    for (let i = 0; i < DUST_CAPACITY; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      scene.add(m);
      this.meshes.push(m);
    }
  }

  /** Call every frame for each player; emits a puff behind their feet at a steady rate while `emitting`. */
  emit(id: string, emitting: boolean, pos: { x: number; y: number; z: number }, faceX: number, faceZ: number, dt: number) {
    if (!emitting || !this.enabled) { this.timers.delete(id); return; }
    let t = (this.timers.get(id) ?? DUST_INTERVAL) + dt;
    while (t >= DUST_INTERVAL) {
      t -= DUST_INTERVAL;
      const len = Math.hypot(faceX, faceZ) || 1;
      const bx = -faceX / len, bz = -faceZ / len;
      const side = (Math.random() - 0.5) * 0.5;
      this.field.spawn(
        pos.x + bx * 0.25 + side * -bz * 0.5, pos.y + 0.05, pos.z + bz * 0.25 + side * bx * 0.5,
        bx * 0.6 + (Math.random() - 0.5) * 0.4, 0.5 + Math.random() * 0.3, bz * 0.6 + (Math.random() - 0.5) * 0.4,
      );
    }
    this.timers.set(id, t);
  }

  forget(id: string) { this.timers.delete(id); }

  update(dt: number) {
    this.field.update(dt);
    this.field.puffs.forEach((p, i) => {
      const m = this.meshes[i]!;
      m.visible = p.active;
      if (p.active) {
        m.position.set(p.x, p.y, p.z);
        m.scale.setScalar(puffScale(p.age));
      }
    });
  }
}
