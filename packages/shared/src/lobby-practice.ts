import { TICK_DT, TUNING } from "./config";
import { LOBBY_MAP } from "./map";
import {
  DEFAULT_ODDS, POWER_UP_SECONDS, PickupField, isItem, padSites, type ItemType, type PadTaken, type PowerUpType,
} from "./pickups";

/** The sim flags a power-up switches on (a player holds one at a time). */
export function powerUpFlags(kind: PowerUpType | undefined) {
  return { doubleJump: kind === "doubleJump" ? 1 : 0, glide: kind === "glide" ? 1 : 0, invulnerable: kind === "invulnerable" ? 1 : 0 };
}

interface Body {
  x: number;
  y: number;
  z: number;
}

/**
 * Pickups in the lobby room: a practice pad that cycles through every pickup type in order, ignoring
 * the host's odds. Grabbing works as in a round (power-ups time out, one item slot, a full slot
 * leaves an item pad alone), but nothing counts. `clear` wipes everything when a round starts or ends.
 * Driven by the room's fixed ticks.
 */
export class LobbyPractice {
  readonly pickups = new PickupField(padSites(LOBBY_MAP), DEFAULT_ODDS, Math.random, { cycle: true, refillSeconds: TUNING.lobbyPadRefillSeconds });
  readonly powerUps = new Map<string, { type: PowerUpType; left: number }>();
  readonly items = new Map<string, ItemType>();
  private readonly useHeld = new Set<string>();

  /** Advance timers one tick and hand the pad to whoever touches it. Returns pickups taken and players whose power-up ran out. */
  step(bodies: ReadonlyMap<string, Body>): { taken: PadTaken[]; expired: string[] } {
    const expired: string[] = [];
    for (const [id, p] of [...this.powerUps]) {
      p.left -= TICK_DT;
      if (p.left <= 1e-9) {
        this.powerUps.delete(id);
        expired.push(id);
      }
    }
    this.pickups.step(TICK_DT);
    const taken = this.pickups.collect(bodies, (id, kind) => !isItem(kind) || !this.items.has(id));
    for (const t of taken) {
      if (isItem(t.kind)) this.items.set(t.playerId, t.kind);
      else this.powerUps.set(t.playerId, { type: t.kind, left: POWER_UP_SECONDS[t.kind] });
    }
    return { taken, expired };
  }

  /** True on a fresh press of use while holding `item`; the item is spent. */
  use(id: string, pressed: boolean, item: ItemType): boolean {
    const wasHeld = this.useHeld.has(id);
    if (pressed) this.useHeld.add(id);
    else this.useHeld.delete(id);
    if (!pressed || wasHeld || this.items.get(id) !== item) return false;
    this.items.delete(id);
    return true;
  }

  /** A player left. */
  remove(id: string) {
    this.powerUps.delete(id);
    this.items.delete(id);
    this.useHeld.delete(id);
  }

  /** Drop every power-up and item and refill the pad from the start of its cycle. */
  clear() {
    this.powerUps.clear();
    this.items.clear();
    this.useHeld.clear();
    this.pickups.reset();
  }
}

