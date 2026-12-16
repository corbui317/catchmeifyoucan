import { TICK_DT, TUNING } from "./config";
import { COURSE_BUTTON, LOBBY_MAP } from "./map";
import { useItem, type ItemEvent } from "./items";
import { rayHitsPlayer, type ShotRay } from "./pistol";
import type { PlayerInput, PlayerState } from "./sim";
import type { SmokeCloud } from "./smoke";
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
 * the host's odds. Grabbing and using works as in a round (power-ups time out, one item slot, a full
 * slot leaves an item pad alone (except a course pad, whose item replaces it), the pistol stuns, the grapple pulls, smoke hides), but nothing counts. `clear` wipes everything when a round starts or ends.
 * Driven by the room's fixed ticks.
 */
export class LobbyPractice {
  readonly pickups = new PickupField(padSites(LOBBY_MAP), DEFAULT_ODDS, Math.random, { cycle: true, refillSeconds: TUNING.lobbyPadRefillSeconds });
  readonly powerUps = new Map<string, { type: PowerUpType; left: number }>();
  readonly items = new Map<string, ItemType>();
  /** Smoke clouds in the lobby, each with the seconds it has left. */
  readonly smokes: SmokeCloud[] = [];
  private readonly useHeld = new Set<string>();
  /** Seconds the course's finish button stays down; it can fire when this is 0. */
  buttonLeft = 0;

  /** Advance timers one tick and hand the pad to whoever touches it. Returns pickups taken, players whose power-up ran out and, when the course's finish button fired this tick, who pressed it. */
  step(bodies: ReadonlyMap<string, Body>): { taken: PadTaken[]; expired: string[]; pressed?: string } {
    const expired: string[] = [];
    for (const [id, p] of [...this.powerUps]) {
      p.left -= TICK_DT;
      if (p.left <= 1e-9) {
        this.powerUps.delete(id);
        expired.push(id);
      }
    }
    for (const c of this.smokes) c.left -= TICK_DT;
    for (let i = this.smokes.length - 1; i >= 0; i--) if (this.smokes[i]!.left <= 1e-9) this.smokes.splice(i, 1);
    this.pickups.step(TICK_DT);
    const taken = this.pickups.collect(bodies, (id, kind, pad) => !isItem(kind) || !this.items.has(id) || this.pickups.isFixed(pad));
    for (const t of taken) {
      if (isItem(t.kind)) this.items.set(t.playerId, t.kind);
      else this.powerUps.set(t.playerId, { type: t.kind, left: POWER_UP_SECONDS[t.kind] });
    }
    return { taken, expired, pressed: this.stepButton(bodies) };
  }

  /** Count the finish button's cooldown down; once up, the first player standing on it presses it. */
  private stepButton(bodies: ReadonlyMap<string, Body>): string | undefined {
    this.buttonLeft = Math.max(0, this.buttonLeft - TICK_DT);
    if (this.buttonLeft > 1e-9) return undefined;
    for (const [id, b] of bodies) {
      const dy = b.y - COURSE_BUTTON.y;
      if (Math.hypot(b.x - COURSE_BUTTON.x, b.z - COURSE_BUTTON.z) <= COURSE_BUTTON.radius && dy >= -0.3 && dy <= 0.6) {
        this.buttonLeft = TUNING.courseButtonCooldownSeconds;
        return id;
      }
    }
    return undefined;
  }

  /**
   * Use held items on the lobby map, as in a round: `players` are everyone's live states, which a
   * pistol stun or grapple pull changes in place. Returns what everyone should see and hear.
   */
  stepItems(inputs: ReadonlyMap<string, PlayerInput>, players: ReadonlyMap<string, PlayerState & { caught?: boolean }>): ItemEvent[] {
    const world = {
      map: LOBBY_MAP,
      nearestHit: (shooterId: string, ray: ShotRay) => {
        let best: { id: string; t: number } | undefined;
        for (const [id, p] of players) {
          const t = id === shooterId || p.caught ? undefined : rayHitsPlayer(ray, p);
          if (t !== undefined && t < (best?.t ?? Infinity)) best = { id, t };
        }
        return best;
      },
      isInvulnerable: (id: string) => (players.get(id)?.invulnerable ?? 0) > 0,
    };
    const events: ItemEvent[] = [];
    for (const [id, input] of inputs) {
      const wasHeld = this.useHeld.has(id);
      if (input.use) this.useHeld.add(id);
      else this.useHeld.delete(id);
      const me = players.get(id);
      if (!me) continue;
      const use = useItem(world, id, me, this.items.get(id), input, wasHeld, !me.caught && me.stun <= 1e-9);
      if (use.spent) this.items.delete(id);
      if (use.stunId) players.get(use.stunId)!.stun = TUNING.pistolStunSeconds;
      if (use.cloud) this.smokes.push(use.cloud);
      if (use.event) events.push(use.event);
    }
    return events;
  }

  /** A player left. */
  remove(id: string) {
    this.powerUps.delete(id);
    this.items.delete(id);
    this.useHeld.delete(id);
  }

  /** Drop every power-up, item and smoke cloud and refill the pad from the start of its cycle. */
  clear() {
    this.powerUps.clear();
    this.items.clear();
    this.useHeld.clear();
    this.smokes.length = 0;
    this.buttonLeft = 0;
    this.pickups.reset();
  }
}

