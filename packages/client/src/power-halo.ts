import * as THREE from "three";
import { PLAYER_RADIUS } from "@catchme/shared";

/** A spinning gold ring around a player's feet while a power-up is active, so everyone can read it. */
export class PowerHalo {
  private readonly mesh: THREE.Mesh;

  constructor(parent: THREE.Object3D) {
    this.mesh = new THREE.Mesh(
      new THREE.TorusGeometry(PLAYER_RADIUS * 1.5, 0.06, 8, 32),
      new THREE.MeshBasicMaterial({ color: 0xffd23f }),
    );
    this.mesh.rotation.x = Math.PI / 2;
    this.mesh.position.y = 0.2;
    this.mesh.visible = false;
    parent.add(this.mesh);
  }

  /** `color` picks the ring's tint; invulnerability also gets a brighter, faster pulse. */
  update(active: boolean, time: number, color = 0xffd23f) {
    this.mesh.visible = active;
    if (active) (this.mesh.material as THREE.MeshBasicMaterial).color.setHex(color);
    if (active) this.mesh.position.y = 0.2 + (Math.sin(time * 4) * 0.5 + 0.5) * 0.5;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
