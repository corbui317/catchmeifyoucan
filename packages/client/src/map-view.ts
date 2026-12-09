import * as THREE from "three";
import { MAP_1, type MapDef } from "@catchme/shared";

const RING_COLORS = [0xffd166, 0x06d6a0, 0x4cc9f0];
const RAMP_COLOR = 0xef476f;
const WALL_COLOR = 0x9b5de5;
const BORDER_COLOR = 0xf8f9fa;
const BASE_Y = -1;
const RING_SEGMENTS = 24; // low-poly on purpose

const flat = (color: number) => new THREE.MeshStandardMaterial({ color, flatShading: true });

/** Build low-poly meshes for a map from the same data the simulation collides against. */
export function buildMapMeshes(map: MapDef = MAP_1): THREE.Group {
  const group = new THREE.Group();

  map.rings.forEach((ring, i) => {
    const profile = [
      new THREE.Vector2(ring.innerRadius, BASE_Y),
      new THREE.Vector2(ring.outerRadius, BASE_Y),
      new THREE.Vector2(ring.outerRadius, ring.y),
      new THREE.Vector2(ring.innerRadius, ring.y),
      new THREE.Vector2(ring.innerRadius, BASE_Y),
    ];
    const mat = flat(RING_COLORS[i % RING_COLORS.length]!);
    mat.side = THREE.DoubleSide;
    group.add(new THREE.Mesh(new THREE.LatheGeometry(profile, RING_SEGMENTS), mat));
  });

  for (const r of map.ramps) {
    // Side profile in (along, height), extruded across the ramp's width.
    const shape = new THREE.Shape([
      new THREE.Vector2(-r.length / 2, BASE_Y),
      new THREE.Vector2(r.length / 2, BASE_Y),
      new THREE.Vector2(r.length / 2, r.highY),
      new THREE.Vector2(-r.length / 2, r.lowY),
    ]);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: r.width, bevelEnabled: false });
    geo.translate(0, 0, -r.width / 2);
    const mesh = new THREE.Mesh(geo, flat(RAMP_COLOR));
    mesh.position.set(r.x, 0, r.z);
    mesh.rotation.y = -r.angle;
    group.add(mesh);
  }

  for (const w of map.walls) {
    const baseY = map.rings.filter((ring) => Math.hypot(w.x, w.z) >= ring.innerRadius).at(-1)!.y;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w.halfLength * 2, w.height, w.halfThickness * 2),
      flat(WALL_COLOR),
    );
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
    const mat = flat(BORDER_COLOR);
    mat.side = THREE.DoubleSide;
    group.add(new THREE.Mesh(new THREE.LatheGeometry(profile, 64), mat));
  }

  return group;
}
