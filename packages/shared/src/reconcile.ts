import { stepPlayer, type PlayerInput, type PlayerState } from "./sim";

/**
 * Client-side prediction bookkeeping. The client applies each input locally
 * right away and remembers it; when an authoritative state arrives (stamped
 * with the last input seq the server processed) we rewind to it and replay
 * the inputs the server has not seen yet.
 */
export class Predictor {
  private pending: PlayerInput[] = [];
  state: PlayerState;

  constructor(initial: PlayerState) {
    this.state = initial;
  }

  /** Apply a new local input immediately. */
  apply(input: PlayerInput) {
    this.pending.push(input);
    this.state = stepPlayer(this.state, input);
  }

  /** Rewind to the server state and replay unacknowledged inputs. Returns the new predicted state. */
  reconcile(server: PlayerState, lastSeq: number): PlayerState {
    this.pending = this.pending.filter((p) => p.seq > lastSeq);
    let s = server;
    for (const p of this.pending) s = stepPlayer(s, p);
    this.state = s;
    return s;
  }

  get pendingCount() {
    return this.pending.length;
  }
}
