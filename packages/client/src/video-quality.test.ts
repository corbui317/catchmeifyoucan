import { describe, expect, it } from "vitest";
import { qualityPlan } from "./video-quality";

describe("quality plan", () => {
  it("low renders smaller, without antialiasing, dust or most scenery", () => {
    const p = qualityPlan("low", 2);
    expect(p).toMatchObject({ antialias: false, dust: false });
    expect(p.pixelRatio).toBeLessThan(1);
    expect(p.sceneryDensity).toBeLessThan(0.5);
  });
  it("medium is full resolution and drops antialiasing only on high-DPI screens", () => {
    expect(qualityPlan("medium", 2)).toMatchObject({ pixelRatio: 2, antialias: false, dust: true, sceneryDensity: 1 });
    expect(qualityPlan("medium", 1).antialias).toBe(true);
  });
  it("high is the full renderer", () => {
    expect(qualityPlan("high", 3)).toMatchObject({ pixelRatio: 3, antialias: true, dust: true, sceneryDensity: 1 });
  });
});
