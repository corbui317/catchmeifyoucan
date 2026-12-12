import { describe, expect, it } from "vitest";
import { DASHBOARD_POSITION, nearDashboard, nextDashboardOpen } from "./dashboard-rules";
import { LOBBY_MAP, surfaceHeight } from "@catchme/shared";

describe("lobby dashboard interaction", () => {
  it("stands inside the lobby room", () => {
    expect(Math.hypot(DASHBOARD_POSITION.x, DASHBOARD_POSITION.z)).toBeLessThan(LOBBY_MAP.outerRadius);
    expect(surfaceHeight(LOBBY_MAP, DASHBOARD_POSITION.x, DASHBOARD_POSITION.z)).toBe(0);
  });
  it("can be used only when close and no round is on", () => {
    const at = { x: DASHBOARD_POSITION.x + 1, z: DASHBOARD_POSITION.z };
    expect(nearDashboard("lobby", at)).toBe(true);
    expect(nearDashboard("ended", at)).toBe(true);
    expect(nearDashboard("running", at)).toBe(false);
    expect(nearDashboard("headstart", at)).toBe(false);
    expect(nearDashboard("lobby", { x: 0, z: 0 })).toBe(false);
    expect(nearDashboard("lobby", undefined)).toBe(false);
  });
  it("F / Y toggles it near the dashboard, and walking away closes it", () => {
    expect(nextDashboardOpen(false, true, true)).toBe(true);
    expect(nextDashboardOpen(true, true, true)).toBe(false);
    expect(nextDashboardOpen(true, false, true)).toBe(true);
    expect(nextDashboardOpen(false, true, false)).toBe(false);
    expect(nextDashboardOpen(true, false, false)).toBe(false);
  });
});
