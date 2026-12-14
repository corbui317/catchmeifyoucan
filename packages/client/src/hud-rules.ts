/** Who sees which HUD element. Kept pure so the rules are testable. */
import { actionLabel, DEFAULT_BINDINGS, type Action, type Bindings, type Device } from "./input/bindings";
import { POWER_UP_SECONDS, TUNING, inSmoke, type PowerUpType, type Vec3 } from "@catchme/shared";

/** A round is on: the head start or the chase itself. */
export const inRound = (phase: string) => phase === "headstart" || phase === "running";

/** The lobby room (or the end-of-round screen): everyone can try the practice props, so pickup HUD shows. */
export const inLobby = (phase: string) => !inRound(phase);

/** The compass bar (with free-runner icons) is for the chaser only, while a round is on. */
export function showCompass(role: string, phase: string): boolean {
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

/** The colour of each power-up on its pad and on the player who holds it. */
export const POWER_UP_COLORS: Record<string, number> = { doubleJump: 0xffd23f, glide: 0x4cc9f0, invulnerable: 0xb5179e, pistol: 0xff7a45, grapple: 0x2ec4b6, smoke: 0xb0b0bc };

/** Short icon text for each power-up, shown inside its HUD ring. */
export const POWER_UP_LABELS: Record<string, string> = { doubleJump: "2×⤒", glide: "🪂", invulnerable: "🛡" };

/**
 * The power-up ring beside the stamina ring: the icon plus how much of its time is left (1 = just taken).
 * Only the owner sees it, in play.
 */
export function powerUpRing(
  role: string, phase: string, caught: boolean, type: string, left: number,
): { visible: boolean; fraction: number; type: string } {
  const total = type ? POWER_UP_SECONDS[type as PowerUpType] : 0;
  const fraction = total ? Math.max(0, Math.min(1, left / total)) : 0;
  return { visible: type !== "" && total > 0 && (showStamina(role, phase) || inLobby(phase)) && !caught, fraction, type };
}

/** Short icon text for each item, shown in the item slot. */
export const ITEM_LABELS: Record<string, string> = { pistol: "🔫", grapple: "🪝", smoke: "💨" };

/** Items that are aimed with the camera crosshair. */
const AIMED_ITEMS: ReadonlySet<string> = new Set(["pistol", "grapple"]);

/** The item slot, bottom-right: shown to its owner in play, empty or full. Caught runners lose their item, so it hides. */
export function itemSlot(role: string, phase: string, caught: boolean, item: string): { visible: boolean; item: string } {
  return { visible: (showStamina(role, phase) || inLobby(phase)) && !caught, item };
}

/** The center crosshair: only while holding something that is aimed, and only for a player in play. */
export function showCrosshair(role: string, phase: string, caught: boolean, item: string): boolean {
  return (showStamina(role, phase) || inLobby(phase)) && !caught && AIMED_ITEMS.has(item);
}

/** An empty pad's countdown ring: filled share rises from 0 to 1 over the refill time. */
export function padCountdown(pad: { full: boolean; refillLeft: number }, refillSeconds: number = TUNING.padRefillSeconds): { visible: boolean; fraction: number } {
  if (pad.full) return { visible: false, fraction: 1 };
  return { visible: true, fraction: Math.max(0, Math.min(1, 1 - pad.refillLeft / refillSeconds)) };
}

/** Mid-round joiners are not in play, so their characters are hidden until the next round. */
export function showCharacter(role: string, phase: string): boolean {
  return !(role === "spectator" && inRound(phase));
}

/** The corner hint: how to capture the mouse until it is captured, then the controls, using the bound keys or pad buttons. */
export function controlsHint(mouseCaptured: boolean, bindings: Bindings = DEFAULT_BINDINGS, device: Device = "keyboard"): string {
  const l = (a: Action) => actionLabel(bindings, a, device);
  const move = device === "pad" ? "left stick" : `${l("forward")} ${l("left")} ${l("back")} ${l("right")}`;
  if (!mouseCaptured) return `Click to capture mouse. ${move} move, ${device === "pad" ? "right stick" : "mouse"} look.`;
  return `${move} move, ${l("sprint")} sprint, ${l("jump")} jump, ${l("dive")} dive, ${l("slide")} slide, ${l("use")} use item`;
}

/** The label for using what is in front of you (the lobby dashboard): the bound key, or the pad button when on a pad. */
export function interactHint(bindings: Bindings = DEFAULT_BINDINGS, device: Device = "keyboard"): string {
  return actionLabel(bindings, "interact", device);
}

/** The spectating line's hint for switching who you watch, using the bound keys or pad buttons. */
export function spectateHint(bindings: Bindings = DEFAULT_BINDINGS, device: Device = "keyboard"): string {
  return `${actionLabel(bindings, "spectatePrev", device)} / ${actionLabel(bindings, "spectateNext", device)}: switch player`;
}

/** Total angular span of the compass bar, in radians (180°). */
export const COMPASS_SPAN = Math.PI;

export interface CompassMark {
  /** Position along the bar, 0 (left end) to 1 (right end). */
  t: number;
  /** True when the runner is outside the span and pinned to an end as an arrow. */
  pinned: boolean;
}

const wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Compass heading (radians clockwise from north = -z) of a camera with the given orbit yaw. */
export const headingOfYaw = (yaw: number) => -yaw;

/**
 * Where a target sits on the compass bar for a camera `yaw` and a chaser at `from`.
 * North is -z, east is +x. Out-of-span targets pin to the nearer end.
 */
export function compassMark(
  yaw: number,
  from: { x: number; z: number },
  to: { x: number; z: number },
): CompassMark {
  const bearing = Math.atan2(to.x - from.x, -(to.z - from.z));
  const rel = wrapPi(bearing - headingOfYaw(yaw));
  const half = COMPASS_SPAN / 2;
  if (Math.abs(rel) > half) return { t: rel < 0 ? 0 : 1, pinned: true };
  return { t: 0.5 + rel / COMPASS_SPAN, pinned: false };
}

/** Bar position (0..1) of a cardinal direction for a camera `yaw`, or null if out of span. */
export function cardinalMark(yaw: number, headingRad: number): number | null {
  const rel = wrapPi(headingRad - headingOfYaw(yaw));
  return Math.abs(rel) > COMPASS_SPAN / 2 ? null : 0.5 + rel / COMPASS_SPAN;
}

export interface CompassRunner {
  role: string;
  caught: boolean;
  color: string;
  x: number;
  z: number;
  y?: number;
}

export interface CompassIcon extends CompassMark {
  color: string;
}

/** Icons to draw: free runners only, none unless the viewer is the chaser in a round. A runner inside smoke is left off. */
export function compassIcons(
  role: string,
  phase: string,
  yaw: number,
  chaser: { x: number; z: number },
  runners: CompassRunner[],
  smokes: readonly Vec3[] = [],
): CompassIcon[] {
  if (!showCompass(role, phase)) return [];
  return runners
    .filter((r) => r.role === "runner" && !r.caught && !inSmoke(smokes, { x: r.x, y: r.y ?? 0, z: r.z }))
    .map((r) => ({ ...compassMark(yaw, chaser, r), color: r.color }));
}
