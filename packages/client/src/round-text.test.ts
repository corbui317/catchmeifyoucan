import { describe, expect, it } from "vitest";
import { formatClock, resultText } from "./round-text";

describe("round hud text", () => {
  it("formats the clock, rounding partial seconds up", () => {
    expect(formatClock(180)).toBe("3:00");
    expect(formatClock(59.2)).toBe("1:00");
    expect(formatClock(-1)).toBe("0:00");
  });
  it("words the result for each side", () => {
    expect(resultText("chaser", "chaser")).toMatch(/caught everyone/);
    expect(resultText("runners", "runner")).toMatch(/survived/);
    expect(resultText("none", "runner")).toMatch(/chaser left/);
  });
});
