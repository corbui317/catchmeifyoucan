import * as THREE from "three";
import { toonGradient } from "./toon";
import type { MapDef } from "@catchme/shared";

/** Ground radius: reaches past the camera far plane, so the ground runs out to the horizon. */
export const GROUND_RADIUS = 950;
const GROUND_COLOR = 0x8fd694;
const HILL_COLORS = [0x6cc47a, 0x7fd18b, 0x5fb36d];
const TRUNK_COLOR = 0x8d5a3b;
const LEAF_COLOR = 0x2fae5a;
/** Gap between the border wall's outer face and the nearest scenery piece. */
const MARGIN = 3;
const HILL_COUNT = 28;
const TREE_COUNT = 70;
const TAU = Math.PI * 2;

export interface SceneryPiece {
  kind: "hill" | "tree";
  x: number;
  z: number;
  /** Footprint radius on the ground; the whole piece lies within this distance of (x, z). */
  radius: number;
  height: number;
}

/** Small deterministic generator, so a map always gets the same scenery. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Radius from the map's center that scenery must stay beyond. */
export function sceneryInnerRadius(map: MapDef): number {
  return (map.border ? map.border.innerRadius + map.border.thickness : map.outerRadius) + MARGIN;
}

/** Whether a map gets outside scenery: the round maps with a border wall, not the lobby. */
export const hasScenery = (map: MapDef): boolean => map.id !== "lobby" && !!map.border;

/** Where the hills and trees go: all beyond the border, none inside playable space. Pure data. */
export function sceneryPlan(map: MapDef, density = 1): SceneryPiece[] {
  if (!hasScenery(map)) return [];
  const rand = rng(map.outerRadius * 7919);
  const inner = sceneryInnerRadius(map);
  const pieces: SceneryPiece[] = [];
  for (let i = 0; i < Math.round(HILL_COUNT * density); i++) {
    const radius = 12 + rand() * 22;
    const dist = inner + radius + 10 + rand() * 260;
    const a = (i + rand() * 0.8) / Math.round(HILL_COUNT * density) * TAU;
    pieces.push({ kind: "hill", x: Math.cos(a) * dist, z: Math.sin(a) * dist, radius, height: radius * (0.35 + rand() * 0.35) });
  }
  for (let i = 0; i < Math.round(TREE_COUNT * density); i++) {
    const height = 3.5 + rand() * 3;
    const radius = height * 0.35;
    const dist = inner + radius + rand() * 120;
    const a = rand() * TAU;
    pieces.push({ kind: "tree", x: Math.cos(a) * dist, z: Math.sin(a) * dist, radius, height });
  }
  return pieces;
}

const toon = (color: number) => new THREE.MeshToonMaterial({ color, gradientMap: toonGradient() });

/**
 * View-only scenery: ground to the horizon plus low-poly hills and trees beyond the border. No
 * collision, not a camera blocker, not in map data. Few instanced meshes sharing geometry and materials.
 */
export function buildScenery(map: MapDef, density = 1): THREE.Object3D {
  const group = new THREE.Group();
  if (!hasScenery(map)) return group;
  const groundY = map.rings.at(-1)!.y;

  // An annulus that starts at the border: the bowl's lower rings must stay uncovered.
  const ground = new THREE.Mesh(new THREE.RingGeometry(map.border!.innerRadius, GROUND_RADIUS, 48), toon(GROUND_COLOR));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = groundY - 0.02;
  group.add(ground);

  const plan = sceneryPlan(map, density);
  const hills = plan.filter((p) => p.kind === "hill");
  const trees = plan.filter((p) => p.kind === "tree");
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const color = new THREE.Color();

  // Hills: half-buried low-poly domes, tinted per instance.
  const hillMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), toon(0xffffff), hills.length);
  hills.forEach((h, i) => {
    m.compose(new THREE.Vector3(h.x, groundY, h.z), q, new THREE.Vector3(h.radius, h.height, h.radius));
    hillMesh.setMatrixAt(i, m);
    hillMesh.setColorAt(i, color.set(HILL_COLORS[i % HILL_COLORS.length]!));
  });
  group.add(hillMesh);

  // Trees: a trunk and a cone of leaves, each one instanced mesh.
  const trunkGeo = new THREE.CylinderGeometry(0.12, 0.18, 1, 6);
  trunkGeo.translate(0, 0.5, 0);
  const leafGeo = new THREE.ConeGeometry(1, 1, 7);
  leafGeo.translate(0, 0.5, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, toon(TRUNK_COLOR), trees.length);
  const leaves = new THREE.InstancedMesh(leafGeo, toon(LEAF_COLOR), trees.length);
  trees.forEach((t, i) => {
    const trunkH = t.height * 0.35;
    m.compose(new THREE.Vector3(t.x, groundY, t.z), q, new THREE.Vector3(t.radius * 0.6, trunkH, t.radius * 0.6));
    trunks.setMatrixAt(i, m);
    m.compose(new THREE.Vector3(t.x, groundY + trunkH * 0.8, t.z), q, new THREE.Vector3(t.radius, t.height - trunkH * 0.8, t.radius));
    leaves.setMatrixAt(i, m);
  });
  group.add(trunks, leaves);
  return group;
}
