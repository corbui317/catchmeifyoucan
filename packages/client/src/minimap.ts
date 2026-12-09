import type { MapDef } from "@catchme/shared";
import { worldToMinimap } from "./hud-rules";

const SIZE = 180;
const canvas = document.getElementById("minimap") as HTMLCanvasElement;
const ctx = canvas.getContext("2d")!;
canvas.width = SIZE;
canvas.height = SIZE;

export interface Marker {
  x: number;
  z: number;
  color: string;
  /** The viewer themself, drawn as a ring. */
  self?: boolean;
}

/** Draw the arena outline and markers. Call only for the chaser; hide the canvas otherwise. */
export function drawMinimap(map: MapDef, markers: Marker[]) {
  const R = map.outerRadius;
  ctx.clearRect(0, 0, SIZE, SIZE);
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  ctx.beginPath();
  ctx.arc(SIZE / 2, SIZE / 2, SIZE / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 1;
  for (const ring of map.rings) {
    ctx.beginPath();
    ctx.arc(SIZE / 2, SIZE / 2, (ring.outerRadius / R) * (SIZE / 2), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(255,255,255,0.7)";
  ctx.lineWidth = 2;
  for (const w of map.walls) {
    const c = Math.cos(w.angle) * w.halfLength, s = Math.sin(w.angle) * w.halfLength;
    const a = worldToMinimap(w.x - c, w.z - s, R, SIZE), b = worldToMinimap(w.x + c, w.z + s, R, SIZE);
    ctx.beginPath();
    ctx.moveTo(a.px, a.py);
    ctx.lineTo(b.px, b.py);
    ctx.stroke();
  }
  for (const m of markers) {
    const { px, py } = worldToMinimap(m.x, m.z, R, SIZE);
    ctx.beginPath();
    ctx.arc(px, py, m.self ? 5 : 4, 0, Math.PI * 2);
    if (m.self) {
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      ctx.fillStyle = m.color;
      ctx.fill();
      ctx.strokeStyle = "#000";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
}

export function setMinimapVisible(visible: boolean) {
  canvas.style.display = visible ? "block" : "none";
}
