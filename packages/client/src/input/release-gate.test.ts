import { describe, expect, it } from "vitest";
import { ReleaseGate } from "./release-gate";
import { EMPTY_FRAME } from "./types";

describe("ReleaseGate", () => {
  it("passes everything until a menu closes", () => {
    const g = new ReleaseGate();
    const f = { ...EMPTY_FRAME, jump: true };
    g.filter(f);
    expect(f.jump).toBe(true);
  });
  it("holds buttons back after a close until all are released", () => {
    const g = new ReleaseGate();
    g.close();
    const held = { ...EMPTY_FRAME, jump: true, moveX: 1 };
    g.filter(held);
    expect(held).toMatchObject({ jump: false, moveX: 1 });
    g.filter({ ...EMPTY_FRAME });
    const again = { ...EMPTY_FRAME, jump: true };
    g.filter(again);
    expect(again.jump).toBe(true);
  });
});
