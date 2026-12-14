/** Pure rules for keyboard and gamepad navigation of the menus (no DOM). */

export type Dir = "up" | "down" | "left" | "right";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const cx = (b: Box) => b.x + b.w / 2;
const cy = (b: Box) => b.y + b.h / 2;

/**
 * Index of the item the cursor moves to from `from` in direction `dir`, or `from` when nothing lies that way.
 * Left and right stay in the same row (the boxes overlap vertically); up and down go to the nearest item
 * clearly above or below, preferring the one most in line.
 */
export function moveFocus(items: Box[], from: number, dir: Dir): number {
  const cur = items[from];
  if (!cur) return items.length > 0 ? 0 : -1;
  let best = from;
  let bestScore = Infinity;
  items.forEach((b, i) => {
    if (i === from) return;
    const dx = cx(b) - cx(cur);
    const dy = cy(b) - cy(cur);
    let score: number;
    if (dir === "left" || dir === "right") {
      const sameRow = Math.abs(dy) < (cur.h + b.h) / 2 - 2;
      if (!sameRow || (dir === "right" ? dx <= 0 : dx >= 0)) return;
      score = Math.abs(dx) + Math.abs(dy);
    } else {
      const apart = dir === "down" ? b.y >= cur.y + cur.h / 2 && dy > 1 : b.y + b.h <= cur.y + cur.h / 2 && dy < -1;
      if (!apart) return;
      score = 4 * Math.abs(dy) + Math.abs(dx); // nearest row first, then the one most in line
    }
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

/** A slider value one step left (-1) or right (+1), kept inside min..max and snapped to the step. */
export function stepValue(value: number, min: number, max: number, step: number, dir: -1 | 1): number {
  const next = Math.round((value + dir * step) / step) * step;
  return Math.min(max, Math.max(min, Number(next.toFixed(6))));
}

/** Next option index in a drop-down; `wrap` is for Enter / A, arrows stop at the ends. */
export function stepOption(index: number, count: number, dir: -1 | 1, wrap: boolean): number {
  const next = index + dir;
  if (wrap) return (next + count) % count;
  return Math.min(count - 1, Math.max(0, next));
}
