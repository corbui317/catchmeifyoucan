import { describe, expect, it } from "vitest";
import { moveFocus, stepOption, stepValue, type Box } from "./menu-nav-rules";

const b = (x: number, y: number, w = 100, h = 30): Box => ({ x, y, w, h });
// Two rows: tabs on top (0,1,2), a slider (3) and a checkbox (4) below, a button (5) at the bottom.
const items = [b(0, 0), b(110, 0), b(220, 0), b(0, 50, 320), b(0, 100, 30), b(0, 150)];

describe("moveFocus", () => {
  it("moves along a row and stops at its ends", () => {
    expect(moveFocus(items, 0, "right")).toBe(1);
    expect(moveFocus(items, 1, "right")).toBe(2);
    expect(moveFocus(items, 2, "right")).toBe(2);
    expect(moveFocus(items, 0, "left")).toBe(0);
  });
  it("moves between rows, not within one", () => {
    expect(moveFocus(items, 3, "up")).toBe(1);
    expect(moveFocus(items, 3, "down")).toBe(4);
    expect(moveFocus(items, 5, "down")).toBe(5);
    expect(moveFocus(items, 0, "up")).toBe(0);
  });
  it("goes to the nearest row, then the item most in line", () => {
    expect(moveFocus(items, 3, "up")).toBe(1); // slider center x=160 lines up with tab 1
    expect(moveFocus([b(0, 0), b(200, 0), b(200, 50)], 2, "up")).toBe(1);
  });
  it("does not jump rows with left or right", () => {
    expect(moveFocus(items, 4, "right")).toBe(4);
  });
  it("starts at the first item when nothing is focused", () => {
    expect(moveFocus(items, -1, "down")).toBe(0);
    expect(moveFocus([], -1, "down")).toBe(-1);
  });
});

describe("stepValue / stepOption", () => {
  it("steps and clamps sliders", () => {
    expect(stepValue(0.5, 0, 1, 0.05, 1)).toBeCloseTo(0.55);
    expect(stepValue(1, 0, 1, 0.05, 1)).toBe(1);
    expect(stepValue(0, 0, 1, 0.05, -1)).toBe(0);
  });
  it("steps drop-downs, wrapping only on request", () => {
    expect(stepOption(2, 3, 1, false)).toBe(2);
    expect(stepOption(2, 3, 1, true)).toBe(0);
    expect(stepOption(0, 3, -1, false)).toBe(0);
  });
});
