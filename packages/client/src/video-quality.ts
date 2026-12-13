import type { Quality } from "./settings/settings";

export interface QualityPlan {
  /** Render-buffer pixels per CSS pixel. */
  pixelRatio: number;
  /** Chosen when the canvas is created; changing it needs a reload. */
  antialias: boolean;
  dust: boolean;
  /** Share of the outside hills and trees that are built. */
  sceneryDensity: number;
}

/**
 * Low: lower resolution, no antialiasing, no dust, fewer scenery pieces. Medium: full resolution,
 * antialiasing only on standard-DPI screens. High: the full renderer. Outlines are on at every level.
 */
export function qualityPlan(q: Quality, devicePixelRatio: number): QualityPlan {
  const dpr = Math.max(0.5, devicePixelRatio);
  if (q === "low") return { pixelRatio: Math.min(dpr, 1) * 0.6, antialias: false, dust: false, sceneryDensity: 0.35 };
  if (q === "medium") return { pixelRatio: dpr, antialias: dpr <= 1, dust: true, sceneryDensity: 1 };
  return { pixelRatio: dpr, antialias: true, dust: true, sceneryDensity: 1 };
}
