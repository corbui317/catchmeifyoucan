import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { MAP_1, type MapDef } from "@catchme/shared";

/** Camera far plane: covers a map of at least 260 units across from any viewpoint. No fog is used. */
export const CAMERA_FAR = 1000;

const RING_COLORS = [0xffd166, 0x06d6a0, 0x4cc9f0];
const RAMP_COLOR = 0xef476f;
const WALL_COLOR = 0x9b5de5;
const BORDER_COLOR = 0xf8f9fa;
const OUTLINE_COLOR = 0x1b1b2f;
const OUTLINE_WIDTH = 0.08;
const BASE_Y = -1;
const RING_SEGMENTS = 48;
const BEVEL = 0.25;

/**
 * Seam for map visuals. The default provider builds shapes from map data; a developer-added glTF
 * provider can return a loaded scene instead. Colliders always come from map data, never from visuals.
 */
export interface MapVisualProvider {
  build(map: MapDef): THREE.Object3D;
}

let gradient: THREE.DataTexture | undefined;
/** Three-band ramp for toon shading. */
function toonGradient(): THREE.DataTexture {
  if (!gradient) {
    gradient = new THREE.DataTexture(new Uint8Array([90, 170, 255]), 3, 1, THREE.RedFormat);
    gradient.minFilter = gradient.magFilter = THREE.NearestFilter;
    gradient.needsUpdate = true;
  }
  return gradient;
}

const toon = (color: number) =>
  new THREE.MeshToonMaterial({ color, gradientMap: toonGradient(), side: THREE.DoubleSide });
const outlineMaterial = new THREE.MeshBasicMaterial({ color: OUTLINE_COLOR, side: THREE.BackSide });

/** Inverted-hull outline: a smooth-normal copy pushed outward, drawn back-face only. */
function outlineHull(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const hull = geo.clone();
  hull.deleteAttribute("normal");
  hull.deleteAttribute("uv");
  const smooth = mergeVertices(hull, 1e-3);
  smooth.computeVertexNormals();
  const pos = smooth.getAttribute("position");
  const nor = smooth.getAttribute("normal");
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      pos.getX(i) + nor.getX(i) * OUTLINE_WIDTH,
      pos.getY(i) + nor.getY(i) * OUTLINE_WIDTH,
      pos.getZ(i) + nor.getZ(i) * OUTLINE_WIDTH,
    );
  }
  return smooth;
}

/** A toon-shaded mesh with its outline hull attached as a child. */
function toonMesh(geo: THREE.BufferGeometry, color: number): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, toon(color));
  mesh.add(new THREE.Mesh(outlineHull(geo), outlineMaterial));
  return mesh;
}

/** Ring cross-section (radius, height) with rounded top corners. */
function ringProfile(inner: number, outer: number, top: number): THREE.Vector2[] {
  const r = Math.min(BEVEL, (outer - inner) / 2, Math.max(0.01, top - BASE_Y));
  const pts: THREE.Vector2[] = [new THREE.Vector2(inner, BASE_Y), new THREE.Vector2(outer, BASE_Y)];
  const steps = 4;
  // Outer top corner, then inner top corner, each a quarter circle.
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * (Math.PI / 2);
    pts.push(new THREE.Vector2(outer - r + Math.cos(a) * r, top - r + Math.sin(a) * r));
  }
  for (let i = 0; i <= steps; i++) {
    const a = Math.PI / 2 + (i / steps) * (Math.PI / 2);
    pts.push(new THREE.Vector2(inner + r + Math.cos(a) * r, top - r + Math.sin(a) * r));
  }
  pts.push(new THREE.Vector2(inner, BASE_Y));
  return pts;
}

/** Default provider: rounded, toon-shaded, outlined meshes built only from map data. */
export const codeBuiltMapVisuals: MapVisualProvider = {
  build(map) {
    const group = new THREE.Group();

    map.rings.forEach((ring, i) => {
      const geo = new THREE.LatheGeometry(ringProfile(ring.innerRadius, ring.outerRadius, ring.y), RING_SEGMENTS);
      group.add(toonMesh(geo, RING_COLORS[i % RING_COLORS.length]!));
    });

    for (const r of map.ramps) {
      // Side profile in (along, height), extruded across the ramp's width, with a rounded bevel.
      const shape = new THREE.Shape([
        new THREE.Vector2(-r.length / 2, BASE_Y),
        new THREE.Vector2(r.length / 2, BASE_Y),
        new THREE.Vector2(r.length / 2, r.highY),
        new THREE.Vector2(-r.length / 2, r.lowY),
      ]);
      const bevel = 0.12;
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: r.width - bevel * 2,
        bevelEnabled: true,
        bevelSize: bevel,
        bevelThickness: bevel,
        bevelSegments: 3,
      });
      geo.translate(0, 0, -(r.width - bevel * 2) / 2);
      const mesh = toonMesh(geo, RAMP_COLOR);
      mesh.position.set(r.x, 0, r.z);
      mesh.rotation.y = -r.angle;
      group.add(mesh);
    }

    for (const w of map.walls) {
      const baseY = map.rings.filter((ring) => Math.hypot(w.x, w.z) >= ring.innerRadius).at(-1)!.y;
      const size = [w.halfLength * 2, w.height, w.halfThickness * 2] as const;
      const radius = Math.min(BEVEL, ...size.map((s) => s / 2.01));
      const mesh = toonMesh(new RoundedBoxGeometry(size[0], size[1], size[2], 3, radius), WALL_COLOR);
      mesh.position.set(w.x, baseY + w.height / 2, w.z);
      mesh.rotation.y = -w.angle;
      group.add(mesh);
    }

    if (map.border) {
      const { innerRadius, thickness, height } = map.border;
      const baseY = map.rings.at(-1)!.y;
      // Profile with a rounded top, spun around the arena.
      const profile = [new THREE.Vector2(innerRadius, BASE_Y), new THREE.Vector2(innerRadius, baseY + height - thickness / 2)];
      for (let i = 1; i < 6; i++) {
        const a = (i / 6) * Math.PI;
        profile.push(new THREE.Vector2(innerRadius + thickness / 2 - Math.cos(a) * (thickness / 2), baseY + height - thickness / 2 + Math.sin(a) * (thickness / 2)));
      }
      profile.push(new THREE.Vector2(innerRadius + thickness, baseY + height - thickness / 2), new THREE.Vector2(innerRadius + thickness, BASE_Y));
      group.add(toonMesh(new THREE.LatheGeometry(profile, 64), BORDER_COLOR));
    }

    return group;
  },
};

/** Build the visuals for a map. Pass a different provider to swap in glTF art. */
export function buildMapMeshes(map: MapDef = MAP_1, provider: MapVisualProvider = codeBuiltMapVisuals): THREE.Object3D {
  return provider.build(map);
}
