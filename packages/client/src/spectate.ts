/** Who a caught or mid-round-joined player may watch: the chaser and runners still in the round. */
export interface SpectateCandidate {
  role: string;
  caught: boolean;
}

export const watchable = (p: SpectateCandidate) => (p.role === "chaser" || p.role === "runner") && !p.caught;

/** Whether this player is out of play and should watch someone else's view. */
export function isSpectating(phase: string, me: SpectateCandidate | undefined): boolean {
  if (!me || (phase !== "headstart" && phase !== "running")) return false;
  return me.caught || me.role === "spectator";
}

/**
 * Follows one player at a time. The spectate button cycles through the remaining players in
 * join order; if the watched player drops out (caught or left), it moves on to the next one.
 */
export class SpectateTracker {
  target: string | undefined;
  private lastCycle = 0;

  /**
   * `players` is every player in join order; `cycle` is the raw button (-1, 0, 1), where only the
   * press counts, not holding. Returns the id to watch, or undefined when no one is left.
   */
  update(players: Iterable<[string, SpectateCandidate]>, cycle: -1 | 0 | 1, selfId: string): string | undefined {
    const ids = [...players].filter(([id, p]) => id !== selfId && watchable(p)).map(([id]) => id);
    const pressed = cycle !== 0 && cycle !== this.lastCycle ? cycle : 0;
    this.lastCycle = cycle;
    if (ids.length === 0) return (this.target = undefined);
    const i = this.target ? ids.indexOf(this.target) : -1;
    if (i < 0) this.target = ids[0];
    else if (pressed) this.target = ids[(i + pressed + ids.length) % ids.length];
    return this.target;
  }

  reset() {
    this.target = undefined;
    this.lastCycle = 0;
  }
}
