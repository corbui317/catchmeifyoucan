import * as THREE from "three";
import { TUNING } from "@catchme/shared";
import { toonGradient } from "./toon";
import { padCountdown } from "./hud-rules";

/** What the view needs to know about a pad; matches the synced pad state. */
export interface PadInfo {
  x: number;
  y: number;
  z: number;
  full: boolean;
  refillLeft: number;
  kind: string;
}

const KIND_COLORS: Record<string, number> = { doubleJump: 0xffd23f, glide: 0x4cc9f0, invulnerable: 0xb5179e };
const EMPTY_COLOR = 0x8d99ae;

const toon = (color: number) => new THREE.MeshToonMaterial({ color, gradientMap: toonGradient() });

interface PadMesh {
  base: THREE.Mesh;
  icon: THREE.Mesh;
  ring: HTMLElement;
}

/**
 * Pickup pads in the world: a disc on the ground with a spinning token above it while full, and a
 * countdown ring (a screen-space HTML ring, projected like the stamina ring) while empty.
 */
export class PadView {
  private readonly group = new THREE.Group();
  private pads: PadMesh[] = [];
  private readonly at = new THREE.Vector3();
  private readonly baseGeo = new THREE.CylinderGeometry(TUNING.padRadius * 0.85, TUNING.padRadius * 0.95, 0.18, 32);
  private readonly iconGeo = new THREE.OctahedronGeometry(0.5);

  constructor(private scene: THREE.Scene, private ringHost: HTMLElement) {
    scene.add(this.group);
  }

  /** Bring the meshes in line with `pads` (empty list = none). `time` is seconds, for the spin and bob. */
  update(pads: readonly PadInfo[], time: number, camera: THREE.Camera) {
    while (this.pads.length > pads.length) this.removeLast();
    while (this.pads.length < pads.length) this.add();
    camera.updateMatrixWorld();
    pads.forEach((info, i) => {
      const m = this.pads[i]!;
      m.base.position.set(info.x, info.y + 0.09, info.z);
      (m.base.material as THREE.MeshToonMaterial).color.setHex(info.full ? (KIND_COLORS[info.kind] ?? 0xffffff) : EMPTY_COLOR);
      m.icon.visible = info.full;
      if (info.full) {
        m.icon.position.set(info.x, info.y + 1.3 + Math.sin(time * 2 + i) * 0.15, info.z);
        m.icon.rotation.y = time * 1.5;
        (m.icon.material as THREE.MeshToonMaterial).color.setHex(KIND_COLORS[info.kind] ?? 0xffffff);
      }
      const cd = padCountdown(info);
      const p = this.at.set(info.x, info.y + 1.2, info.z).project(camera);
      if (cd.visible && p.z < 1 && Math.abs(p.x) < 1.2 && Math.abs(p.y) < 1.2) {
        m.ring.style.display = "block";
        m.ring.style.transform = `translate(${((p.x + 1) / 2) * innerWidth}px, ${((1 - p.y) / 2) * innerHeight}px)`;
        m.ring.style.setProperty("--p", `${cd.fraction * 100}%`);
      } else m.ring.style.display = "none";
    });
  }

  private add() {
    const base = new THREE.Mesh(this.baseGeo, toon(EMPTY_COLOR));
    const icon = new THREE.Mesh(this.iconGeo, toon(0xffffff));
    this.group.add(base, icon);
    const ring = document.createElement("div");
    ring.className = "padring";
    this.ringHost.appendChild(ring);
    this.pads.push({ base, icon, ring });
  }

  private removeLast() {
    const m = this.pads.pop()!;
    this.group.remove(m.base, m.icon);
    (m.base.material as THREE.Material).dispose();
    (m.icon.material as THREE.Material).dispose();
    m.ring.remove();
  }

  dispose() {
    while (this.pads.length) this.removeLast();
    this.scene.remove(this.group);
    this.baseGeo.dispose();
    this.iconGeo.dispose();
  }
}
