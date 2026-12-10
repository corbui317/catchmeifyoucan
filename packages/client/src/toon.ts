import * as THREE from "three";

let gradient: THREE.DataTexture | undefined;

/** Three hard light bands: the "toon" look. One texture shared by every cartoon material (map and characters). */
export function toonGradient(): THREE.DataTexture {
  if (!gradient) {
    gradient = new THREE.DataTexture(new Uint8Array([90, 170, 255]), 3, 1, THREE.RedFormat);
    gradient.minFilter = gradient.magFilter = THREE.NearestFilter;
    gradient.needsUpdate = true;
  }
  return gradient;
}
