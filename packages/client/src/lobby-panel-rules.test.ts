import { describe, expect, it } from "vitest";
import { formatRoundTime, panelShown, panelView, type PanelInput, type PanelPlayer } from "./lobby-panel-rules";

const pl = (id: string, o: Partial<PanelPlayer> = {}): PanelPlayer => ({ id, nickname: id.toUpperCase(), color: "#f00", hat: "none", score: 0, lastRoundScore: 0, ...o });
const input = (o: Partial<PanelInput> = {}): PanelInput => ({
  players: [pl("a"), pl("b")], hostId: "a", meId: "a", roundsPlayed: 0, maxPlayers: 8, minPlayers: 2,
  mapName: "Park", roundSeconds: 90, powerups: true, collapsed: false, interactKey: "F", ...o,
});

describe("formatRoundTime", () => {
  it("shows m:ss", () => {
    expect(formatRoundTime(90)).toBe("1:30");
    expect(formatRoundTime(120)).toBe("2:00");
    expect(formatRoundTime(45)).toBe("0:45");
  });
});

describe("panelView rows", () => {
  it("has a bold-title count and one row per player with badges instead of words", () => {
    const v = panelView(input({ players: [pl("a", { hat: "cap" }), pl("b")], meId: "a" }));
    expect(v.title).toBe("Lobby 2/8");
    expect(v.rows.map((r) => r.name)).toEqual(["A", "B"]);
    expect(v.rows[0]!.badges.map((b) => b.kind)).toEqual(["host", "hat", "you"]);
    expect(v.rows[1]!.badges).toEqual([]);
    expect(v.rows[0]!.score).toBeNull();
  });
  it("marks only the viewer as you", () => {
    const v = panelView(input({ meId: "b" }));
    expect(v.rows[0]!.badges.map((b) => b.kind)).toEqual(["host"]);
    expect(v.rows[1]!.badges.map((b) => b.kind)).toEqual(["you"]);
  });
});

describe("panelView settings and hints", () => {
  it("lists map, round time as m:ss and power-ups on three lines", () => {
    const v = panelView(input());
    expect(v.settings).toEqual([
      { label: "Map", value: "Park" },
      { label: "Round", value: "1:30" },
      { label: "Power-ups", value: "On" },
    ]);
    expect(panelView(input({ powerups: false })).settings[2]!.value).toBe("Off");
  });
  it("shows the dashboard hint with the bound key to the host only", () => {
    expect(panelView(input({ interactKey: "G" })).dashboardHint).toBe("Change at the dashboard (G)");
    expect(panelView(input({ meId: "b" })).dashboardHint).toBeNull();
  });
  it("suggests a map to the host only", () => {
    expect(panelView(input({ suggestedMapName: "Arena" })).suggestion).toContain("Arena");
    expect(panelView(input({ meId: "b", suggestedMapName: "Arena" })).suggestion).toBeNull();
  });
  it("needs two players to start", () => {
    const one = panelView(input({ players: [pl("a")] }));
    expect(one.startDisabled).toBe(true);
    expect(one.needMore).toBe("Need at least 2 players");
    const two = panelView(input());
    expect(two.startDisabled).toBe(false);
    expect(two.needMore).toBeNull();
  });
  it("shows Start round to the host only", () => {
    expect(panelView(input()).showStart).toBe(true);
    expect(panelView(input({ meId: "b" })).showStart).toBe(false);
  });
});

describe("scoreboard mode", () => {
  it("ranks by score with the last round's gain and says Next round", () => {
    const v = panelView(input({ roundsPlayed: 2, players: [pl("a", { score: 2 }), pl("b", { score: 5, lastRoundScore: 3 })] }));
    expect(v.title).toBe("Scoreboard 2/8");
    expect(v.subtitle).toBe("After round 2");
    expect(v.rows.map((r) => r.name)).toEqual(["B", "A"]);
    expect(v.rows[0]!.score).toEqual({ total: 5, gain: 3 });
    expect(v.startLabel).toBe("Next round");
  });
});

describe("collapsed", () => {
  it("shows an arrow and a tab, and hides Start round", () => {
    const open = panelView(input());
    expect(open.arrow).toBe("▾");
    const v = panelView(input({ collapsed: true }));
    expect(v.collapsed).toBe(true);
    expect(v.arrow).toBe("▸");
    expect(v.tabLabel).toBe("◂"); // arrow only, no text
    expect(v.showStart).toBe(false);
  });
});

describe("panelShown", () => {
  it("shows between rounds and hides during one", () => {
    expect(panelShown("lobby")).toBe(true);
    expect(panelShown("ended")).toBe(true);
    expect(panelShown("headstart")).toBe(false);
    expect(panelShown("running")).toBe(false);
  });
});
