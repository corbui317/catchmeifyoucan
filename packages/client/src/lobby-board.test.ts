import { describe, expect, it } from "vitest";
import { STADIUM, LOBBY_MAP } from "@catchme/shared";
import { BOARD_PLACEMENT, BOARD_SIZE, boardRows, boardTitle } from "./lobby-board";

const p = (nickname: string, score: number, lastRoundScore = 0) => ({ nickname, color: "#fff", score, lastRoundScore });

describe("boardRows", () => {
  it("lists players in join order before any round", () => {
    expect(boardRows([p("A", 0), p("B", 0)], 0).map((r) => r.text)).toEqual(["A", "B"]);
  });
  it("ranks by score with the last round's gain after a round", () => {
    const rows = boardRows([p("A", 2), p("B", 5, 3)], 1);
    expect(rows.map((r) => r.text)).toEqual(["B  5  (+3)", "A  2"]);
    expect(boardTitle(1)).toContain("round 1");
  });
});

describe("scoreboard placement", () => {
  it("hangs on the end fence opposite the practice props, in front of it", () => {
    const props = LOBBY_MAP.cover!.filter((c) => c.kind === "block").map((c) => (c.kind === "block" ? c.x : 0));
    expect(Math.sign(BOARD_PLACEMENT.x)).toBe(-Math.sign(props[0]!));
    expect(BOARD_PLACEMENT.x).toBeGreaterThan(-STADIUM.halfLength + STADIUM.wallThickness);
    expect(BOARD_PLACEMENT.x - BOARD_SIZE.depth / 2).toBeCloseTo(-(STADIUM.halfLength - STADIUM.wallThickness));
  });
  it("is centred on the field, fits under the fence top and faces the field", () => {
    expect(BOARD_PLACEMENT.z).toBe(0);
    expect(BOARD_PLACEMENT.y + BOARD_SIZE.height / 2).toBeLessThanOrEqual(STADIUM.wallHeight);
    expect(BOARD_PLACEMENT.y - BOARD_SIZE.height / 2).toBeGreaterThan(STADIUM.rows * STADIUM.rowRise);
    // Face normal after rotation about y points along +x.
    expect(Math.round(Math.sin(BOARD_PLACEMENT.rotationY))).toBe(1);
  });
});
