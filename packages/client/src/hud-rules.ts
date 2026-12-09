/** Who sees which HUD element. Kept pure so the rules are testable. */

const inRound = (phase: string) => phase === "headstart" || phase === "running";

/** The minimap (with live runner markers) is for the chaser only, while a round is on. */
export function showMinimap(role: string, phase: string): boolean {
  return role === "chaser" && inRound(phase);
}

/** Anyone who can move (runner or chaser) sees their own stamina ring while a round is on. */
export function showStamina(role: string, phase: string): boolean {
  return (role === "runner" || role === "chaser") && inRound(phase);
}

/** The stamina ring: shown only to its owner, in play, and only while not full. Green fraction = stamina left. */
export function staminaRing(role: string, phase: string, caught: boolean, stamina: number, max = 1): { visible: boolean; fraction: number } {
  const fraction = Math.max(0, Math.min(1, stamina / max));
  return { visible: showStamina(role, phase) && !caught && fraction < 1, fraction };
}

/** Mid-round joiners are not in play, so their characters are hidden until the next round. */
export function showCharacter(role: string, phase: string): boolean {
  return !(role === "spectator" && inRound(phase));
}

/** The corner hint: how to capture the mouse until it is captured, then the controls. */
export function controlsHint(mouseCaptured: boolean): string {
  return mouseCaptured
    ? "WASD move, Shift sprint, Space jump, E dive"
    : "Click to capture mouse. WASD / left stick move, mouse / right stick look.";
}

/** Map a world x/z to pixel coordinates on a square minimap of `size` px covering the arena. */
export function worldToMinimap(x: number, z: number, outerRadius: number, size: number): { px: number; py: number } {
  const k = size / 2 / outerRadius;
  return { px: size / 2 + x * k, py: size / 2 + z * k };
}
