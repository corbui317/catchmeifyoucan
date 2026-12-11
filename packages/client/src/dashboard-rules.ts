import { LOBBY_MAP, type PickupType } from "@catchme/shared";
import { inRound } from "./hud-rules";

/** Where the dashboard stands in the lobby room: against the wall, off to one side of the scoreboard. */
export const DASHBOARD_POSITION = { x: -(LOBBY_MAP.outerRadius - 2.2) * Math.SQRT1_2, z: (LOBBY_MAP.outerRadius - 2.2) * Math.SQRT1_2 } as const;
/** How close (units, plan view) a player must stand to use it. */
export const DASHBOARD_REACH = 3.5;

/** Whether `pos` can use the dashboard: the lobby room is showing (no round) and the player is close. */
export function nearDashboard(phase: string, pos: { x: number; z: number } | undefined): boolean {
  if (!pos || inRound(phase)) return false;
  return Math.hypot(pos.x - DASHBOARD_POSITION.x, pos.z - DASHBOARD_POSITION.z) <= DASHBOARD_REACH;
}


/** Display names of the pickup types on the dashboard. */
export const ODDS_LABELS: Record<PickupType, string> = { doubleJump: "Double jump", glide: "Glide", invulnerable: "Invulnerability", pistol: "Pistol" };

/** Pressing F / Y while near opens it; pressing again closes it. Returns the new open state. */
export function nextDashboardOpen(open: boolean, pressed: boolean, near: boolean): boolean {
  if (!near) return false;
  return pressed ? !open : open;
}
