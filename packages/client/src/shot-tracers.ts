import * as THREE from "three";
import type { Vec3 } from "@catchme/shared";

/** How long a pistol tracer stays visible (seconds). */
const LIFE = 0.12;

/** Short-lived bright lines: a pistol shot from where it started to where it ended, or a grapple rope. */
export class ShotTracers {
  private readonly lines: Array<{ line: THREE.Line; born: number; life: number }> = [];

  constructor(private scene: THREE.Scene) {}

  /** `color` and `life` (seconds) let other lines, such as a grapple rope, share the fade. */
  add(from: Vec3, to: Vec3, now: number, color = 0xfff2a8, life = LIFE) {
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(from.x, from.y, from.z), new THREE.Vector3(to.x, to.y, to.z)]);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true }));
    this.scene.add(line);
    this.lines.push({ line, born: now, life });
  }

  /** Fade and remove tracers; call every frame with the current time in seconds. */
  update(now: number) {
    for (let i = this.lines.length - 1; i >= 0; i--) {
      const { line, born, life } = this.lines[i]!;
      const age = (now - born) / life;
      if (age >= 1) {
        this.scene.remove(line);
        line.geometry.dispose();
        (line.material as THREE.Material).dispose();
        this.lines.splice(i, 1);
      } else (line.material as THREE.LineBasicMaterial).opacity = 1 - age;
    }
  }
}
