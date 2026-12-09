import { describe, expect, it } from "vitest";
import { formatClock, resultText, roleText } from "./round-text";

describe("round hud text", () => {
  it("formats the clock, rounding partial seconds up", () => {
    expect(formatClock(180)).toBe("3:00");
    expect(formatClock(59.2)).toBe("1:00");
    expect(formatClock(-1)).toBe("0:00");
  });
  it("tells a caught runner they are out instead of to run", () => {
    expect(roleText("runner", false)).toBe("Run!");
    expect(roleText("runner", true)).toBe("Caught! Spectating");
    expect(roleText("spectator", false)).toBe("Spectating");
    expect(roleText("chaser", false)).toBe("You are the CHASER");
    expect(roleText("", false)).toBe("");
  });
  it("words the result for each side", () => {
    expect(resultText("chaser", "chaser")).toMatch(/caught everyone/);
    expect(resultText("runners", "runner")).toMatch(/survived/);
    expect(resultText("none", "runner")).toMatch(/chaser left/);
  });
});
