import { surfaceHeight, type MapDef } from "@catchme/shared";
import type { AudioEngine } from "./engine";
import { StepTracker, heartbeatInterval, positionalGain } from "./mix";

export interface AudioPlayer {
  /** Feet position (the character's origin, same as the simulation's y). */
  pos: { x: number; y: number; z: number };
  role: string;
  caught: boolean;
  /** 0 none, 1 lunge, 2 ground. */
  dive: number;
  slide: number;
  /** 1 while on a ladder. */
  climb?: number;
}

export interface AudioFrame {
  /** Map the round is played on, for footstep grounding. */
  map: MapDef;
  now: number; // seconds
  phase: string;
  headstartLeft: number;
  myId: string;
  /** Own dive state (from prediction, which leads the server). */
  myDive: number;
  /** Own slide state (from prediction). */
  mySlide: number;
  /** Own ladder state (from prediction). */
  myClimb?: number;
  players: Map<string, AudioPlayer>;
  /** Pickup pads, in a fixed order; a change of `full` makes the take or refill sound. Omit when there are none. */
  pads?: Array<{ x: number; y: number; z: number; full: boolean }>;
}

interface Track {
  steps: StepTracker;
  caught: boolean;
  dive: number;
  slide: number;
  /** Height at the last rung sound while climbing, or null when off a ladder. */
  rungY: number | null;
}

/** Height climbed between ladder rung sounds. */
export const RUNG_SPACING = 0.6;

/** Turns per-frame game state into sound triggers. */
export class AudioDirector {
  private tracks = new Map<string, Track>();
  private lastCount = 0;
  private lastPhase = "";
  private nextBeat = 0;
  private padsFull: boolean[] = [];

  constructor(private engine: AudioEngine) {}

  update(f: AudioFrame) {
    const me = f.players.get(f.myId);
    const dist = (p: AudioPlayer) => (me && p !== me ? Math.hypot(p.pos.x - me.pos.x, p.pos.y - me.pos.y, p.pos.z - me.pos.z) : 0);

    for (const id of [...this.tracks.keys()]) if (!f.players.has(id)) this.tracks.delete(id);
    for (const [id, p] of f.players) {
      let t = this.tracks.get(id);
      if (!t) {
        t = { steps: new StepTracker(), caught: p.caught, dive: 0, slide: 0, rungY: null };
        this.tracks.set(id, t);
      }
      const gain = positionalGain(dist(p));
      const grounded = Math.abs(p.pos.y - surfaceHeight(f.map, p.pos.x, p.pos.z, p.pos.y)) < 0.15;
      const dive = id === f.myId ? f.myDive : p.dive;
      const slide = id === f.myId ? f.mySlide : p.slide;
      const climbing = (id === f.myId ? f.myClimb ?? p.climb ?? 0 : p.climb ?? 0) > 0 && !p.caught;
      if (climbing) {
        // A rung sound for every RUNG_SPACING climbed (up or down), and one on the grab.
        if (t.rungY === null) t.rungY = p.pos.y;
        if (Math.abs(p.pos.y - t.rungY) >= RUNG_SPACING) {
          t.rungY = p.pos.y;
          this.engine.ladderRung(gain);
        }
        t.steps.reset();
      } else {
        t.rungY = null;
        if (!p.caught && dive === 0 && slide === 0 && t.steps.update(p.pos, grounded)) this.engine.footstep(gain);
        else if (p.caught || dive !== 0 || slide !== 0) t.steps.reset();
      }
      if (dive === 1 && t.dive !== 1) this.engine.dive(gain);
      if (p.caught && !t.caught) this.engine.catchSound(Math.max(gain, id === f.myId ? 1 : 0));
      if (slide === 1 && t.slide !== 1 && !p.caught) this.engine.slide(gain);
      t.dive = dive;
      t.slide = slide;
      t.caught = p.caught;
    }

    // Pads: a chirp when one is taken, a bell when it fills again, quieter the farther away it is.
    const pads = f.pads ?? [];
    pads.forEach((pad, i) => {
      const was = this.padsFull[i];
      if (was !== undefined && was !== pad.full && me) {
        const g = positionalGain(Math.hypot(pad.x - me.pos.x, pad.y - me.pos.y, pad.z - me.pos.z));
        if (pad.full) this.engine.padRefill(g);
        else this.engine.pickup(g);
      }
      this.padsFull[i] = pad.full;
    });
    this.padsFull.length = pads.length;

    // Countdown beeps during the head start, a higher one when the round begins.
    const count = f.phase === "headstart" ? Math.ceil(f.headstartLeft) : 0;
    if (count > 0 && count !== this.lastCount) this.engine.countdown(false);
    if (f.phase === "running" && this.lastPhase === "headstart") this.engine.countdown(true);
    this.lastCount = count;
    this.lastPhase = f.phase;

    // Runner heartbeat: faster as the chaser closes in.
    const chaser = [...f.players.values()].find((p) => p.role === "chaser");
    if (me && me.role === "runner" && !me.caught && chaser && (f.phase === "headstart" || f.phase === "running")) {
      if (f.now >= this.nextBeat) {
        const d = dist(chaser);
        this.engine.heartbeat(0.5 + 0.5 * (1 - Math.min(1, d / 30)));
        this.nextBeat = f.now + heartbeatInterval(d);
      }
    } else {
      this.nextBeat = 0;
    }
  }
}
