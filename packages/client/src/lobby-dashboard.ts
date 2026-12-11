import * as THREE from "three";
import { DASHBOARD_POSITION } from "./dashboard-rules";

/** The dashboard prop: a small console on a stand, facing the middle of the lobby room. */
export class LobbyDashboardProp {
  readonly root = new THREE.Group();

  constructor() {
    const body = new THREE.MeshToonMaterial({ color: 0x2b4c7e });
    const screen = new THREE.MeshToonMaterial({ color: 0x9be7ff, emissive: 0x2a8fb0 });
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.6, 0.8), body);
    stand.position.y = 0.8;
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 0.3), body);
    top.position.set(0, 2.2, 0);
    top.rotation.x = -0.25;
    const face = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.1, 0.05), screen);
    face.position.set(0, 2.2, 0.17);
    face.rotation.x = -0.25;
    this.root.add(stand, top, face);
    this.root.position.set(DASHBOARD_POSITION.x, 0, DASHBOARD_POSITION.z);
    this.root.rotation.y = Math.atan2(-DASHBOARD_POSITION.x, -DASHBOARD_POSITION.z);
  }

  dispose() {
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
  }
}
