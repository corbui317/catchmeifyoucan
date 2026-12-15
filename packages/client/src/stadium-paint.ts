import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { STADIUM, type MapDef, type WallDef } from "@catchme/shared";
import { toonGradient } from "./toon";

/**
 * The lobby stadium's floor paint: field, end zones, yard lines, yard numbers, running track and
 * lane lines. Pure decoration drawn flat on the floor; it has no collider and changes no gameplay.
 */

const TRACK_COLOR = 0xe07a5f;
const FIELD_COLOR = 0x52b788;
const HOME_ZONE_COLOR = 0x4361ee;
const AWAY_ZONE_COLOR = 0xef476f;
const LINE_COLOR = 0xffffff;
const LINE_WIDTH = 0.18;
const LANES = 3;
/** Yard lines every 3 units across the 30-unit playing area between the end zones: 10 "yards" each. */
const YARD_STEP = 3;
const DIGIT_HEIGHT = 1.4;
const DIGIT_WIDTH = 0.8;
const DIGIT_STROKE = 0.2;
/** How far from the sideline the numbers sit. */
const NUMBER_INSET = 1.8;
/** Paint layers, bottom to top, so they never fight over the same depth. */
const LAYER_STEP = 0.02;

/** A flat rectangle on the floor, centered at (x, z), `w` along x and `d` along z. */
export interface PaintRect {
  x: number;
  z: number;
  w: number;
  d: number;
  color: number;
  /** 0 = lowest layer (track), higher paints on top. */
  layer: number;
}

/** A flat filled polygon on the floor (a convex outline, in order around its edge). */
export interface PaintPolygon {
  points: Array<{ x: number; z: number }>;
  color: number;
  layer: number;
}

/** A flat line of `width` along a polyline on the floor, for the curved lane lines. */
export interface PaintStrip {
  points: Array<{ x: number; z: number }>;
  width: number;
  color: number;
  layer: number;
  /** Which lane divider (1 = next to the field, up to the track's outer edge). */
  lane: number;
}

/** Straight stretches of a rounded outline are cut into pieces at most this long. */
const STRAIGHT_STEP = 2;
/** Segments around each rounded quarter turn. */
const CORNER_SEGMENTS = 12;

/** The outline of a rectangle (`halfX` by `halfZ`) with all four corners rounded to `radius`, in order around its edge. */
function roundedRectOutline(halfX: number, halfZ: number, radius: number): Array<{ x: number; z: number }> {
  const cx = halfX - radius;
  const cz = halfZ - radius;
  const pts: Array<{ x: number; z: number }> = [];
  // Each corner sweeps a quarter turn around its own center: (+x,+z) from 0 degrees, then 90, 180 and 270.
  for (const [sx, sz, startDeg] of [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]] as const) {
    const arc: Array<{ x: number; z: number }> = [];
    for (let i = 0; i <= CORNER_SEGMENTS; i++) {
      const a = ((startDeg + (90 * i) / CORNER_SEGMENTS) * Math.PI) / 180;
      arc.push({ x: sx * cx + radius * Math.cos(a), z: sz * cz + radius * Math.sin(a) });
    }
    // The straight side from the previous corner's end to this corner's start, in short pieces.
    const prev = pts.at(-1);
    if (prev) {
      const first = arc[0]!;
      const n = Math.max(1, Math.ceil(Math.hypot(first.x - prev.x, first.z - prev.z) / STRAIGHT_STEP));
      for (let i = 1; i < n; i++) pts.push({ x: prev.x + ((first.x - prev.x) * i) / n, z: prev.z + ((first.z - prev.z) * i) / n });
    }
    pts.push(...arc);
  }
  // Close the loop with the last side back to the first corner.
  const last = pts.at(-1)!;
  const first = pts[0]!;
  const n = Math.max(1, Math.ceil(Math.hypot(first.x - last.x, first.z - last.z) / STRAIGHT_STEP));
  for (let i = 1; i < n; i++) pts.push({ x: last.x + ((first.x - last.x) * i) / n, z: last.z + ((first.z - last.z) * i) / n });
  return pts;
}

/** Whether a point is strictly inside the playing field (end zones included). */
const onField = (p: { x: number; z: number }): boolean =>
  Math.abs(p.x) < STADIUM.fieldHalfLength - 1e-6 && Math.abs(p.z) < STADIUM.fieldHalfWidth - 1e-6;

/**
 * The running track: one rounded slab out to the track's outer edge (the field is painted over its
 * middle) and the lane lines, which curve around the corners on the same center as the outer edge.
 * A line is not drawn where it would cross the field's square corners.
 */
export function stadiumTrackPlan(): { slab: PaintPolygon; lanes: PaintStrip[] } {
  const s = STADIUM;
  const slab: PaintPolygon = {
    points: roundedRectOutline(s.fieldHalfLength + s.trackWidth, s.fieldHalfWidth + s.trackWidth, s.trackCornerRadius),
    color: TRACK_COLOR,
    layer: 0,
  };
  const lanes: PaintStrip[] = [];
  for (let lane = 1; lane <= LANES; lane++) {
    const inset = (s.trackWidth * lane) / LANES;
    const loop = roundedRectOutline(s.fieldHalfLength + inset, s.fieldHalfWidth + inset, s.trackCornerRadius - (s.trackWidth - inset));
    // Start the walk on a point off the field, then split wherever the line dips onto it.
    const at = loop.findIndex((p) => !onField(p));
    const ordered = [...loop.slice(at), ...loop.slice(0, at)];
    let run: Array<{ x: number; z: number }> = [];
    const flush = () => {
      if (run.length > 1) lanes.push({ points: run, width: LINE_WIDTH, color: LINE_COLOR, layer: 2, lane });
      run = [];
    };
    for (const p of [...ordered, ordered[0]!]) {
      if (onField(p)) flush();
      else run.push(p);
    }
    flush();
  }
  return { slab, lanes };
}

/** The two grays of the stepped bleacher rows, light then mid, alternating row by row. */
const BLEACHER_GRAYS = [0xcfd2d6, 0x9ca1a8] as const;

/** The color of a lobby bleacher row (a stepped, walkable wall); the back walls, end fences and other maps' walls keep their own. */
export function bleacherRowColor(map: MapDef, wall: WallDef): number | undefined {
  if (map.id !== "lobby" || !wall.walkableTop) return undefined;
  const row = Math.round(wall.height / STADIUM.rowRise) - 1;
  return BLEACHER_GRAYS[row % 2];
}

/** Seven-segment layout, each digit as the segments lit: a top, b upper right, c lower right, d bottom, e lower left, f upper left, g middle. */
const SEGMENTS: Record<string, string> = {
  "0": "abcdef", "1": "bc", "2": "abdeg", "3": "abcdg", "4": "bcfg", "5": "acdfg", "6": "acdefg", "7": "abc", "8": "abcdefg", "9": "abcdfg",
};

/** One digit's strokes, in (u right, v up) from its center. */
function digitStrokes(digit: string): Array<{ u: number; v: number; w: number; h: number }> {
  const hw = DIGIT_WIDTH / 2;
  const hh = DIGIT_HEIGHT / 2;
  const s = DIGIT_STROKE;
  const horizontal = (v: number) => ({ u: 0, v, w: DIGIT_WIDTH, h: s });
  const vertical = (u: number, v: number) => ({ u, v, w: s, h: hh });
  const parts: Record<string, { u: number; v: number; w: number; h: number }> = {
    a: horizontal(hh - s / 2), g: horizontal(0), d: horizontal(-hh + s / 2),
    b: vertical(hw - s / 2, hh / 2), c: vertical(hw - s / 2, -hh / 2),
    f: vertical(-hw + s / 2, hh / 2), e: vertical(-hw + s / 2, -hh / 2),
  };
  return [...(SEGMENTS[digit] ?? "")].map((k) => parts[k]!);
}

/** A hollow rectangle outline of `thickness`, as four strips. */
function frame(halfX: number, halfZ: number, thickness: number, color: number, layer: number): PaintRect[] {
  return [
    { x: 0, z: -halfZ, w: halfX * 2 + thickness, d: thickness, color, layer },
    { x: 0, z: halfZ, w: halfX * 2 + thickness, d: thickness, color, layer },
    { x: -halfX, z: 0, w: thickness, d: halfZ * 2 - thickness, color, layer },
    { x: halfX, z: 0, w: thickness, d: halfZ * 2 - thickness, color, layer },
  ];
}

/** The yard number at line index i (0..10): 10, 20, 30, 40, 50, 40, 30, 20, 10 for the inner lines. */
const yardLabel = (i: number): string => String((5 - Math.abs(i - 5)) * 10);

/** Where every rectangle of paint goes (the track is in stadiumTrackPlan). Pure data, so it can be tested without a renderer. */
export function stadiumPaintPlan(): PaintRect[] {
  const s = STADIUM;
  const rects: PaintRect[] = [];
  const fx = s.fieldHalfLength;
  const fz = s.fieldHalfWidth;
  const zoneInner = fx - s.endZoneDepth;

  // The field, painted over the middle of the (rounded) track slab, which stadiumTrackPlan draws.
  rects.push({ x: 0, z: 0, w: fx * 2, d: fz * 2, color: FIELD_COLOR, layer: 1 });

  // Two differently colored end zones.
  for (const [side, color] of [[-1, HOME_ZONE_COLOR], [1, AWAY_ZONE_COLOR]] as const) {
    rects.push({ x: side * (zoneInner + s.endZoneDepth / 2), z: 0, w: s.endZoneDepth, d: fz * 2, color, layer: 2 });
  }

  // Field edge and yard lines: from the goal line at one end zone to the other.
  rects.push(...frame(fx, fz, LINE_WIDTH, LINE_COLOR, 3));
  const lines = Math.round((zoneInner * 2) / YARD_STEP);
  for (let i = 0; i <= lines; i++) {
    rects.push({ x: -zoneInner + i * YARD_STEP, z: 0, w: LINE_WIDTH, d: fz * 2, color: LINE_COLOR, layer: 3 });
  }

  // Yard numbers on the inner lines, along both sidelines, upright for the bleachers on that side.
  for (let i = 1; i < lines; i++) {
    const label = yardLabel(i);
    const cx = -zoneInner + i * YARD_STEP;
    for (const side of [-1, 1]) {
      // Viewed from the +z bleachers, text's right is +x and up is -z; from the -z side it is turned half a turn.
      const cz = side * (fz - NUMBER_INSET);
      [...label].forEach((digit, n) => {
        const u0 = (n - (label.length - 1) / 2) * (DIGIT_WIDTH + 0.3);
        for (const st of digitStrokes(digit)) {
          rects.push({ x: cx + side * (u0 + st.u), z: cz - side * st.v, w: st.w, d: st.h, color: LINE_COLOR, layer: 4 });
        }
      });
    }
  }
  return rects;
}

/** Whether a map gets the stadium paint: only the lobby. */
export const hasStadiumPaint = (map: MapDef): boolean => map.id === "lobby";

/** The paint as meshes: one merged mesh per color and layer, lying just above the floor (y = 0). */
export function buildStadiumPaint(map: MapDef): THREE.Group {
  const group = new THREE.Group();
  group.name = "stadium-paint";
  if (!hasStadiumPaint(map)) return group;
  const groups = new Map<string, { color: number; layer: number; geos: THREE.BufferGeometry[] }>();
  const add = (color: number, layer: number, geo: THREE.BufferGeometry) => {
    const key = `${layer}:${color}`;
    let entry = groups.get(key);
    if (!entry) groups.set(key, (entry = { color, layer, geos: [] }));
    entry.geos.push(geo);
  };
  for (const r of stadiumPaintPlan()) {
    const geo = new THREE.PlaneGeometry(r.w, r.d);
    geo.rotateX(-Math.PI / 2);
    geo.translate(r.x, 0, r.z);
    add(r.color, r.layer, geo);
  }
  const { slab, lanes } = stadiumTrackPlan();
  // Shapes lie in x/y; turned flat, a shape's y becomes -z.
  const slabGeo = new THREE.ShapeGeometry(new THREE.Shape(slab.points.map((p) => new THREE.Vector2(p.x, -p.z))));
  slabGeo.rotateX(-Math.PI / 2);
  add(slab.color, slab.layer, slabGeo);
  for (const strip of lanes) {
    // Each piece of a curved line is a short rectangle, a little longer than the piece so the joins have no gaps.
    for (let i = 0; i + 1 < strip.points.length; i++) {
      const a = strip.points[i]!;
      const b = strip.points[i + 1]!;
      const geo = new THREE.PlaneGeometry(Math.hypot(b.x - a.x, b.z - a.z) + strip.width, strip.width);
      geo.rotateX(-Math.PI / 2);
      geo.rotateY(-Math.atan2(b.z - a.z, b.x - a.x));
      geo.translate((a.x + b.x) / 2, 0, (a.z + b.z) / 2);
      add(strip.color, strip.layer, geo);
    }
  }
  for (const { color, layer, geos } of groups.values()) {
    const material = new THREE.MeshToonMaterial({ color, gradientMap: toonGradient(), polygonOffset: true, polygonOffsetFactor: -(layer + 1), polygonOffsetUnits: -(layer + 1) });
    const mesh = new THREE.Mesh(mergeGeometries(geos)!, material);
    mesh.position.y = (layer + 1) * LAYER_STEP;
    mesh.renderOrder = layer;
    group.add(mesh);
    for (const g of geos) g.dispose();
  }
  return group;
}
