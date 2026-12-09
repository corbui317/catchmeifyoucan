export interface Snapshot {
  /** Local receive time in ms. */
  t: number;
  x: number;
  y: number;
  z: number;
}

/** Keeps recent snapshots of a remote player and samples a smooth position at a past render time. */
export class SnapshotBuffer {
  private snaps: Snapshot[] = [];

  push(snap: Snapshot) {
    this.snaps.push(snap);
    if (this.snaps.length > 32) this.snaps.shift();
  }

  /** Position at `renderTime`: interpolated between bracketing snapshots, else clamped to the nearest end. */
  sample(renderTime: number): { x: number; y: number; z: number } | undefined {
    const s = this.snaps;
    if (s.length === 0) return undefined;
    const first = s[0]!;
    if (renderTime <= first.t) return first;
    for (let n = 1; n < s.length; n++) {
      const b = s[n]!;
      if (renderTime <= b.t) {
        const a = s[n - 1]!;
        const f = (renderTime - a.t) / (b.t - a.t || 1);
        return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f };
      }
    }
    return s[s.length - 1]!;
  }
}
