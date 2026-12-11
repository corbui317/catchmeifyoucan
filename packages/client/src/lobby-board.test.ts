import { describe, expect, it } from "vitest";
import { boardRows, boardTitle } from "./lobby-board";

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
