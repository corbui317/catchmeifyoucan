import { STADIUM } from "@catchme/shared";
import { inRound } from "./hud-rules";

/** Where the dashboard stands in the lobby stadium: on the running track along the sideline, at midfield. */
export const DASHBOARD_POSITION = { x: 0, z: -(STADIUM.fieldHalfWidth + STADIUM.trackWidth / 2) } as const;
/** How close (units, plan view) a player must stand to use it. */
export const DASHBOARD_REACH = 3.5;

/** Whether `pos` can use the dashboard: the lobby room is showing (no round) and the player is close. */
export function nearDashboard(phase: string, pos: { x: number; z: number } | undefined): boolean {
  if (!pos || inRound(phase)) return false;
  return Math.hypot(pos.x - DASHBOARD_POSITION.x, pos.z - DASHBOARD_POSITION.z) <= DASHBOARD_REACH;
}


/** Pressing F / Y while near opens it; pressing again closes it. Returns the new open state. */
export function nextDashboardOpen(open: boolean, pressed: boolean, near: boolean): boolean {
  if (!near) return false;
  return pressed ? !open : open;
}
