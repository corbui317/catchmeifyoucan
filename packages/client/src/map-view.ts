import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { toonGradient } from "./toon";
import { bleacherRowColor, buildStadiumPaint, hasStadiumPaint } from "./stadium-paint";
import { coverBounds, groundHeight, type CoverDef, type LadderDef, type MapDef, type OpeningDef, type RingDef } from "@catchme/shared";

/** Camera far plane: covers a map of at least 260 units across from any viewpoint. No fog is used. */
export const CAMERA_FAR = 1000;

const RING_COLORS = [0xffd166, 0x06d6a0, 0x4cc9f0, 0xf4a261, 0x90be6d];
const COVER_COLORS = { pillar: 0x9b5de5, arc: 0xf15bb5, block: 0x00bbf9 };
const RAMP_COLOR = 0xef476f;
const WALL_COLOR = 0x9b5de5;
const LADDER_COLOR = 0xffd23f;
const BORDER_COLOR = 0xf8f9fa;
const OUTLINE_COLOR = 0x1b1b2f;
const OUTLINE_WIDTH = 0.08;
const BASE_Y = -1;
const RING_SEGMENTS = 48;
const BEVEL = 0.25;
const TAU = Math.PI * 2;
/** Bevel on extruded shapes (curved walls, ramps). */
const EXTRUDE_BEVEL = 0.12;

/**
 * Seam for map visuals. The default provider builds shapes from map data; a developer-added glTF
 * provider can return a loaded scene instead. Colliders always come from map data, never from visuals.
 */
export interface MapVisualProvider {
  build(map: MapDef): THREE.Object3D;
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

/**
 * Ring cross-section (radius, height). Top corners are rounded where the ring meets a cliff and
 * left sharp where it joins a neighbour at the same height (flat to slope), so terraces read as one surface.
 */
function ringProfile(ring: RingDef, roundInner: boolean, roundOuter: boolean): THREE.Vector2[] {
  const { innerRadius: inner, outerRadius: outer } = ring;
  const yIn = ring.y;
  const yOut = ring.endY ?? ring.y;
  const pts: THREE.Vector2[] = [new THREE.Vector2(inner, BASE_Y), new THREE.Vector2(outer, BASE_Y)];
  const steps = 4;
  if (roundOuter) {
    const r = Math.min(BEVEL, (outer - inner) / 2, Math.max(0.01, yOut - BASE_Y));
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * (Math.PI / 2);
      pts.push(new THREE.Vector2(outer - r + Math.cos(a) * r, yOut - r + Math.sin(a) * r));
    }
  } else {
    pts.push(new THREE.Vector2(outer, yOut));
  }
  if (roundInner) {
    const r = Math.min(BEVEL, (outer - inner) / 2, Math.max(0.01, yIn - BASE_Y));
    for (let i = 0; i <= steps; i++) {
      const a = Math.PI / 2 + (i / steps) * (Math.PI / 2);
      pts.push(new THREE.Vector2(inner + r + Math.cos(a) * r, yIn - r + Math.sin(a) * r));
    }
  } else {
    pts.push(new THREE.Vector2(inner, yIn));
  }
  pts.push(new THREE.Vector2(inner, BASE_Y));
  return pts;
}

/** A stretch of a piece's length: solid to the ground (`clearance` null), or a lintel from `clearance` up over a gap. */
export interface Span {
  from: number;
  to: number;
  clearance: number | null;
}

/**
 * Cut `[lo, hi]` into spans around the openings (as ranges already in the same units): solid pieces
 * between them and a lintel over each. Overlapping or out-of-range openings are merged or clipped.
 */
export function pieceSpans(lo: number, hi: number, gaps: ReadonlyArray<{ from: number; to: number; clearance: number }>): Span[] {
  const sorted = gaps
    .map((g) => ({ ...g, from: Math.max(lo, g.from), to: Math.min(hi, g.to) }))
    .filter((g) => g.to > g.from)
    .sort((a, b) => a.from - b.from);
  const spans: Span[] = [];
  let at = lo;
  for (const g of sorted) {
    const from = Math.max(at, g.from);
    if (g.to <= from) continue;
    if (from > at) spans.push({ from: at, to: from, clearance: null });
    spans.push({ from, to: g.to, clearance: g.clearance });
    at = g.to;
  }
  if (at < hi) spans.push({ from: at, to: hi, clearance: null });
  return spans;
}

/** The openings of a piece as ranges along `[-half, half]` (walls, blocks). */
const straightGaps = (openings: readonly OpeningDef[] | undefined) =>
  (openings ?? []).map((o) => ({ from: o.center - o.halfWidth, to: o.center + o.halfWidth, clearance: o.clearance }));

/** A box piece (wall or block) as spans along its length, each a rounded box; the group is placed and turned by the caller. */
function boxSpans(opts: { halfLength: number; halfDepth: number; height: number; baseY: number; openings?: readonly OpeningDef[]; bevel: number; segments: number; color: number }): THREE.Group {
  const group = new THREE.Group();
  const top = opts.baseY + opts.height;
  for (const span of pieceSpans(-opts.halfLength, opts.halfLength, straightGaps(opts.openings))) {
    const bottom = span.clearance === null ? BASE_Y : opts.baseY + span.clearance;
    const size = [span.to - span.from, top - bottom, opts.halfDepth * 2] as const;
    const radius = Math.min(opts.bevel, ...size.map((v) => v / 2.01));
    const mesh = toonMesh(new RoundedBoxGeometry(size[0], size[1], size[2], opts.segments, radius), opts.color);
    mesh.position.set((span.from + span.to) / 2, (top + bottom) / 2, 0);
    group.add(mesh);
  }
  return group;
}

/** An arc wall from angle a0 to a1 (plan view), standing from `bottom` up to `top`. */
function arcSpanMesh(c: Extract<CoverDef, { kind: "arc" }>, a0: number, a1: number, bottom: number, top: number, color: number): THREE.Mesh {
  // Plan-view outline (shape y is world z): an arc band with round ends, extruded and bevelled.
  const bevel = EXTRUDE_BEVEL;
  const R = c.radius;
  const ht = c.halfThickness - bevel;
  const shape = new THREE.Shape();
  shape.moveTo(Math.cos(a0) * (R + ht), Math.sin(a0) * (R + ht));
  shape.absarc(0, 0, R + ht, a0, a1, false);
  shape.absarc(Math.cos(a1) * R, Math.sin(a1) * R, ht, a1, a1 + Math.PI, false);
  shape.absarc(0, 0, R - ht, a1, a0, true);
  shape.absarc(Math.cos(a0) * R, Math.sin(a0) * R, ht, a0 + Math.PI, a0 + 2 * Math.PI, false);
  const depth = top - bottom - 2 * bevel;
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3 });
  // Extrusion runs along +z; stand it up (y' = -z, z' = y) so its top face sits at `top`.
  geo.rotateX(Math.PI / 2);
  geo.translate(c.cx, top - bevel, c.cz);
  return toonMesh(geo, color);
}

/** A cover piece's mesh, standing on the ground at `baseY` and reaching down to the map's base. */
function coverMesh(c: CoverDef, baseY: number): THREE.Object3D {
  const color = COVER_COLORS[c.kind];
  const top = baseY + c.height;
  if (c.kind === "pillar") {
    const r = c.radius;
    const b = Math.min(BEVEL, r / 2);
    const profile = [new THREE.Vector2(r, BASE_Y), new THREE.Vector2(r, top - b)];
    for (let i = 1; i <= 4; i++) {
      const a = (i / 4) * (Math.PI / 2);
      profile.push(new THREE.Vector2(r - b + Math.cos(a) * b, top - b + Math.sin(a) * b));
    }
    profile.push(new THREE.Vector2(0, top));
    const mesh = toonMesh(new THREE.LatheGeometry(profile, 24), color);
    mesh.position.set(c.x, 0, c.z);
    return mesh;
  }
  if (c.kind === "arc") {
    if (!c.openings?.length) return arcSpanMesh(c, c.startAngle, c.endAngle, BASE_Y, top, color);
    // Spans along the arc in radians from its start; each opening's angle is wrapped into the arc.
    const span = c.endAngle - c.startAngle;
    const group = new THREE.Group();
    const gaps = c.openings.map((o) => {
      const rel = ((((o.center - c.startAngle) % TAU) + TAU) % TAU);
      const half = o.halfWidth / c.radius;
      return { from: rel - half, to: rel + half, clearance: o.clearance };
    });
    for (const sp of pieceSpans(0, span, gaps)) {
      const bottom = sp.clearance === null ? BASE_Y : baseY + sp.clearance;
      group.add(arcSpanMesh(c, c.startAngle + sp.from, c.startAngle + sp.to, bottom, top, color));
    }
    return group;
  }
  if (c.openings?.length) {
    const group = boxSpans({ halfLength: c.halfX, halfDepth: c.halfZ, height: c.height, baseY, openings: c.openings, bevel: c.cornerRadius, segments: 4, color });
    group.position.set(c.x, 0, c.z);
    group.rotation.y = -c.angle;
    return group;
  }
  const size = [c.halfX * 2, top - BASE_Y, c.halfZ * 2] as const;
  const radius = Math.min(c.cornerRadius, ...size.map((v) => v / 2.01));
  const mesh = toonMesh(new RoundedBoxGeometry(size[0], size[1], size[2], 4, radius), color);
  mesh.position.set(c.x, (top + BASE_Y) / 2, c.z);
  mesh.rotation.y = -c.angle;
  return mesh;
}

/** A ladder: two rails and rungs standing against the face. Built facing +x, then turned to the ladder's angle. */
function ladderMesh(l: LadderDef): THREE.Group {
  const group = new THREE.Group();
  const height = l.topY - l.baseY + 0.4; // rails stand a little above the roof edge as handholds
  const railMat = toon(LADDER_COLOR);
  const rungGeo = new THREE.CylinderGeometry(0.05, 0.05, l.width, 8);
  rungGeo.rotateX(Math.PI / 2);
  for (const side of [-1, 1]) {
    const rail = toonMesh(new RoundedBoxGeometry(0.14, height, 0.14, 2, 0.06), LADDER_COLOR);
    rail.position.set(0.1, height / 2, (side * l.width) / 2);
    group.add(rail);
  }
  for (let y = 0.5; y < height - 0.3; y += 0.6) {
    const rung = new THREE.Mesh(rungGeo, railMat);
    rung.position.set(0.1, y, 0);
    group.add(rung);
  }
  group.position.set(l.x, l.baseY, l.z);
  group.rotation.y = -l.angle;
  return group;
}

/** Default provider: rounded, toon-shaded, outlined meshes built only from map data. */
export const codeBuiltMapVisuals: MapVisualProvider = {
  build(map) {
    const group = new THREE.Group();

    const topAt = (ring: RingDef, outer: boolean) => (outer ? (ring.endY ?? ring.y) : ring.y);
    map.rings.forEach((ring, i) => {
      const inner = map.rings[i - 1];
      const outer = map.rings[i + 1];
      const roundInner = !inner || topAt(inner, true) !== ring.y;
      const roundOuter = !outer || topAt(ring, true) !== outer.y;
      const geo = new THREE.LatheGeometry(ringProfile(ring, roundInner, roundOuter), RING_SEGMENTS);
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
      const bevel = EXTRUDE_BEVEL;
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
      const baseY = groundHeight(map, w.x, w.z);
      if (w.openings?.length) {
        const spans = boxSpans({ halfLength: w.halfLength, halfDepth: w.halfThickness, height: w.height, baseY, openings: w.openings, bevel: BEVEL, segments: 3, color: WALL_COLOR });
        spans.position.set(w.x, 0, w.z);
        spans.rotation.y = -w.angle;
        group.add(spans);
        continue;
      }
      const size = [w.halfLength * 2, w.height, w.halfThickness * 2] as const;
      const radius = Math.min(BEVEL, ...size.map((s) => s / 2.01));
      const mesh = toonMesh(new RoundedBoxGeometry(size[0], size[1], size[2], 3, radius), bleacherRowColor(map, w) ?? WALL_COLOR);
      mesh.position.set(w.x, baseY + w.height / 2, w.z);
      mesh.rotation.y = -w.angle;
      group.add(mesh);
    }

    for (const c of map.cover ?? []) {
      const at = coverBounds(c);
      group.add(coverMesh(c, groundHeight(map, at.x, at.z)));
    }

    for (const l of map.ladders ?? []) group.add(ladderMesh(l));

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

    if (hasStadiumPaint(map)) group.add(buildStadiumPaint(map));

    return group;
  },
};

/** Build the visuals for a map. Pass a different provider to swap in glTF art. */
export function buildMapMeshes(map: MapDef, provider: MapVisualProvider = codeBuiltMapVisuals): THREE.Object3D {
  return provider.build(map);
}

/**
 * Free the GPU memory held by map visuals built here: every geometry, and every material except the
 * shared outline. Call after removing them from the scene, e.g. when the host switches maps.
 */
export function disposeMapMeshes(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    const mats: THREE.Material[] = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) if (m !== outlineMaterial) m.dispose();
  });
}
