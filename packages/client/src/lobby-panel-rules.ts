/** What the lobby panel shows, worked out from the room state. Pure: no DOM. */

export interface PanelPlayer {
  id: string;
  nickname: string;
  color: string;
  hat: string;
  score: number;
  lastRoundScore: number;
}

export interface PanelInput {
  players: PanelPlayer[];
  hostId: string;
  meId: string;
  roundsPlayed: number;
  maxPlayers: number;
  minPlayers: number;
  mapName: string;
  roundSeconds: number;
  powerups: boolean;
  collapsed: boolean;
  /** Label of the key or button that opens the dashboard, e.g. "F". */
  interactKey: string;
  /** Map suggested for this many players, shown to the host when it differs from the chosen one. */
  suggestedMapName?: string;
}

export interface Badge {
  kind: "host" | "hat" | "you";
  /** Short text or emoji shown in the badge. */
  icon: string;
  /** Tooltip. */
  title: string;
}

export interface PanelRow {
  id: string;
  color: string;
  name: string;
  badges: Badge[];
  /** Only once a round has been played. */
  score: { total: number; gain: number } | null;
}

export interface PanelView {
  title: string;
  /** Small line under the title once a round has been played. */
  subtitle: string;
  collapsed: boolean;
  /** ▾ when open (click to collapse), ▸ when collapsed. */
  arrow: string;
  /** Just an arrow on the tab that stays on screen while collapsed. */
  tabLabel: string;
  rows: PanelRow[];
  settings: { label: string; value: string }[];
  /** "Change at the dashboard (F)", host only. */
  dashboardHint: string | null;
  suggestion: string | null;
  showStart: boolean;
  startLabel: string;
  startDisabled: boolean;
  /** Small line under Start round. */
  needMore: string | null;
}

/** 90 -> "1:30", 120 -> "2:00". */
/** The panel shows between rounds (lobby, results) and gets out of the way during one. */
export function panelShown(phase: string): boolean {
  return phase === "lobby" || phase === "ended";
}

export function formatRoundTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function panelView(i: PanelInput): PanelView {
  const scored = i.roundsPlayed > 0;
  const isHost = i.hostId === i.meId;
  const sorted = [...i.players];
  if (scored) sorted.sort((a, b) => b.score - a.score);
  const rows = sorted.map((p): PanelRow => {
    const badges: Badge[] = [];
    if (p.id === i.hostId) badges.push({ kind: "host", icon: "★", title: "Host" });
    if (p.hat !== "none") badges.push({ kind: "hat", icon: "🎩", title: `Hat: ${p.hat}` });
    if (p.id === i.meId) badges.push({ kind: "you", icon: "you", title: "That's you" });
    return { id: p.id, color: p.color, name: p.nickname, badges, score: scored ? { total: p.score, gain: p.lastRoundScore } : null };
  });
  const title = `${scored ? "Scoreboard" : "Lobby"} ${i.players.length}/${i.maxPlayers}`;
  const enough = i.players.length >= i.minPlayers;
  return {
    title,
    subtitle: scored ? `After round ${i.roundsPlayed}` : "",
    collapsed: i.collapsed,
    arrow: i.collapsed ? "▸" : "▾",
    tabLabel: "◂",
    rows,
    settings: [
      { label: "Map", value: i.mapName },
      { label: "Round", value: formatRoundTime(i.roundSeconds) },
      { label: "Power-ups", value: i.powerups ? "On" : "Off" },
    ],
    dashboardHint: isHost ? `Change at the dashboard (${i.interactKey})` : null,
    suggestion: isHost && i.suggestedMapName ? `Suggested for ${i.players.length} players: ${i.suggestedMapName}` : null,
    showStart: isHost && !i.collapsed,
    startLabel: scored ? "Next round" : "Start round",
    startDisabled: !enough,
    needMore: enough ? null : `Need at least ${i.minPlayers} players`,
  };
}
