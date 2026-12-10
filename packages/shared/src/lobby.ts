import { DEFAULT_MAP_ID, MAP_2 } from "./map";

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;
export const DEFAULT_ROUND_SECONDS = 180;
export const MIN_ROUND_SECONDS = 30;
export const MAX_ROUND_SECONDS = 600;
export const MAX_NICKNAME_LENGTH = 16;

export const PLAYER_COLORS = [
  "#e6194b", "#f58231", "#ffe119", "#3cb44b", "#42d4f4", "#4363d8", "#911eb4", "#f032e6",
] as const;
export const HATS = ["none", "cap", "tophat", "crown", "party"] as const;
export type Hat = (typeof HATS)[number];

export interface JoinOptions {
  nickname?: string;
  color?: string;
  hat?: string;
}

export const clampRoundSeconds = (v: unknown): number => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return DEFAULT_ROUND_SECONDS;
  return Math.min(MAX_ROUND_SECONDS, Math.max(MIN_ROUND_SECONDS, n));
};

/** Untrusted join options to a safe profile. Empty nickname becomes "Player". */
export function sanitizeProfile(o: JoinOptions | undefined): { nickname: string; color: string; hat: Hat } {
  const nickname = String(o?.nickname ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_NICKNAME_LENGTH) || "Player";
  const color = (PLAYER_COLORS as readonly string[]).includes(String(o?.color)) ? String(o?.color) : PLAYER_COLORS[0];
  const hat = (HATS as readonly string[]).includes(String(o?.hat)) ? (o!.hat as Hat) : "none";
  return { nickname, color, hat };
}

/** Id of the map suggested for big groups. */
export const BIG_MAP_ID = MAP_2.id;
export const BIG_GROUP_SIZE = 6;

/** Map the lobby suggests for `playerCount` players. Only a hint: it never switches the map. */
export function suggestMapId(playerCount: number, available: readonly string[], fallback = DEFAULT_MAP_ID): string {
  return playerCount >= BIG_GROUP_SIZE && available.includes(BIG_MAP_ID) ? BIG_MAP_ID : fallback;
}
