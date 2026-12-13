/** Pure rules for the welcome screen (animation curves and the "skip after Leave room" flag). */

const SKIP_KEY = "catchme.skipWelcome";

/** Leave room reloads the page; this flag makes the reload go straight to the start menu. */
export function skipWelcomeNextLoad(storage: Pick<Storage, "setItem">) {
  try {
    storage.setItem(SKIP_KEY, "1");
  } catch {
    /* private mode: the welcome screen just shows again */
  }
}

/** True when the welcome screen should be skipped. The flag is used up, so a plain reload shows it again. */
export function consumeSkipWelcome(storage: Pick<Storage, "getItem" | "removeItem">): boolean {
  try {
    const skip = storage.getItem(SKIP_KEY) === "1";
    if (skip) storage.removeItem(SKIP_KEY);
    return skip;
  } catch {
    return false;
  }
}

/** Gentle idle motion of letter `i` at time `t` seconds: vertical bob, and a small tilt and turn. */
export function letterIdle(i: number, t: number) {
  return { y: Math.sin(t * 2 + i * 0.9) * 0.3, tilt: Math.sin(t * 1.6 + i * 1.3) * 0.07, turn: Math.sin(t * 1.1 + i) * 0.12 };
}

/** How long one letter takes to bounce out, and the stagger between letters. */
export const BOUNCE_SECONDS = 0.85;
export const BOUNCE_STAGGER = 0.06;

/** Extra height of a letter `t` seconds after entering: a small squat, then it springs up and away. */
export function bounceOutOffset(t: number): number {
  if (t <= 0) return 0;
  const squat = 0.18;
  if (t < squat) return -Math.sin((t / squat) * Math.PI * 0.5) * 0.9;
  const u = (t - squat) / (BOUNCE_SECONDS - squat);
  return -0.9 + u * u * 40;
}
