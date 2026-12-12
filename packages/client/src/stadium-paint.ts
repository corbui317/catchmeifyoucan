import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { STADIUM, type MapDef } from "@catchme/shared";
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

/** Where every piece of paint goes. Pure data, so it can be tested without a renderer. */
export function stadiumPaintPlan(): PaintRect[] {
  const s = STADIUM;
  const rects: PaintRect[] = [];
  const fx = s.fieldHalfLength;
  const fz = s.fieldHalfWidth;
  const zoneInner = fx - s.endZoneDepth;

  // Track: one slab out to the track's outer edge, with the field painted over its middle.
  const trackX = fx + s.trackWidth;
  const trackZ = fz + s.trackWidth;
  rects.push({ x: 0, z: 0, w: trackX * 2, d: trackZ * 2, color: TRACK_COLOR, layer: 0 });
  rects.push({ x: 0, z: 0, w: fx * 2, d: fz * 2, color: FIELD_COLOR, layer: 1 });
  // Lane lines: the track's outer edge and the dividers between lanes.
  for (let k = 1; k <= LANES; k++) {
    const inset = (s.trackWidth * k) / LANES;
    rects.push(...frame(fx + inset, fz + inset, LINE_WIDTH, LINE_COLOR, 2));
  }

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
  for (const r of stadiumPaintPlan()) {
    const key = `${r.layer}:${r.color}`;
    let entry = groups.get(key);
    if (!entry) groups.set(key, (entry = { color: r.color, layer: r.layer, geos: [] }));
    const geo = new THREE.PlaneGeometry(r.w, r.d);
    geo.rotateX(-Math.PI / 2);
    geo.translate(r.x, 0, r.z);
    entry.geos.push(geo);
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
