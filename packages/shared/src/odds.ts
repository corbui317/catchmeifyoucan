import { PICKUP_TYPES, type PickupOdds, type PickupType } from "./pickups";

/** Each pickup's chance as a whole percentage. Always a whole number per type and 100 in total. */
export type OddsPercents = Record<PickupType, number>;

/** Spread `total` whole units over `shares` (non-negative) in proportion, largest remainders first. */
function apportion(total: number, shares: readonly number[]): number[] {
  const sum = shares.reduce((a, b) => a + b, 0);
  const exact = sum > 0 ? shares.map((s) => (s / sum) * total) : shares.map(() => total / Math.max(shares.length, 1));
  const out = exact.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = exact.map((e, i) => [e - Math.floor(e), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; left > 0 && order.length > 0; k = (k + 1) % order.length, left--) out[order[k]![1]]! += 1;
  return out;
}

/** Equal odds for every type, totalling 100. */
export function equalOdds(): OddsPercents {
  const parts = apportion(100, PICKUP_TYPES.map(() => 1));
  return Object.fromEntries(PICKUP_TYPES.map((t, i) => [t, parts[i]!])) as OddsPercents;
}

/**
 * Set one type's percentage (clamped and rounded to 0..100); the others rescale in proportion so the
 * total stays 100. If the others were all 0 they share the remainder evenly.
 */
export function setOdd(current: Readonly<OddsPercents>, type: PickupType, percent: number): OddsPercents {
  const n = Math.round(Number(percent));
  const value = Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : current[type];
  const others = PICKUP_TYPES.filter((t) => t !== type);
  const parts = apportion(100 - value, others.map((t) => current[t]));
  const out = { [type]: value } as OddsPercents;
  others.forEach((t, i) => (out[t] = parts[i]!));
  return out;
}

/** The weights a pad roll uses: types at 0% are left out so they never roll. */
export function oddsToWeights(odds: Readonly<OddsPercents>): PickupOdds {
  const w: PickupOdds = {};
  for (const t of PICKUP_TYPES) if (odds[t] > 0) w[t] = odds[t];
  return w;
}

/** An untrusted "set odds" message, or undefined if malformed. */
export function parseOddsMessage(m: unknown): { type: PickupType; percent: number } | undefined {
  const msg = (m ?? {}) as { type?: unknown; percent?: unknown };
  if (!(PICKUP_TYPES as readonly unknown[]).includes(msg.type)) return undefined;
  if (typeof msg.percent !== "number" || !Number.isFinite(msg.percent)) return undefined;
  return { type: msg.type as PickupType, percent: msg.percent };
}

/** Display name of each pickup type, shared by the dashboard and the chat announcements. */
export const PICKUP_NAMES: Record<PickupType, string> = { doubleJump: "Double jump", glide: "Glide", invulnerable: "Invulnerability", pistol: "Pistol", grapple: "Grapple", smoke: "Smoke bomb" };
