/** One reading of the server process, taken from its /health endpoint. */
export interface ServerSample {
  /** Wall-clock ms when the sample was taken. */
  at: number;
  /** Cumulative CPU time (user + system) the server process has used, ms. */
  cpuMs: number;
  /** Resident memory, bytes. */
  rssBytes: number;
}

export interface LoadReport {
  bots: number;
  durationSec: number;
  /** Server CPU as a percentage of ONE core (100 = one core fully used). */
  cpuPercent: number;
  peakRssMb: number;
  /** Bytes the server sent to all bots together, per second. */
  serverSentBytesPerSec: number;
  serverSentMbps: number;
  /** Bytes the bots sent to the server, per second. */
  serverReceivedBytesPerSec: number;
  /** Average per bot, bytes per second. */
  perBotSentBytesPerSec: number;
  /** What the bots did with the new moves and items, summed over all bots, if counted. */
  actions?: BotActions;
}

export interface BotActions {
  slides: number;
  pickups: Record<string, number>;
  uses: Record<string, number>;
}

/** Add up per-bot counts. */
export function sumActions(all: BotActions[]): BotActions {
  const total: BotActions = { slides: 0, pickups: {}, uses: {} };
  for (const a of all) {
    total.slides += a.slides;
    for (const k of ["pickups", "uses"] as const) for (const [kind, n] of Object.entries(a[k])) total[k][kind] = (total[k][kind] ?? 0) + n;
  }
  return total;
}

export function buildReport(args: {
  bots: number;
  samples: ServerSample[];
  bytesToBots: number;
  bytesFromBots: number;
  actions?: BotActions;
}): LoadReport {
  const { bots, samples, bytesToBots, bytesFromBots, actions } = args;
  const first = samples[0];
  const last = samples[samples.length - 1];
  if (!first || !last || last.at <= first.at) throw new Error("need at least two server samples spanning time");
  const sec = (last.at - first.at) / 1000;
  return {
    bots,
    durationSec: round(sec, 1),
    cpuPercent: round(((last.cpuMs - first.cpuMs) / (sec * 1000)) * 100, 1),
    peakRssMb: round(Math.max(...samples.map((s) => s.rssBytes)) / 1024 / 1024, 1),
    serverSentBytesPerSec: Math.round(bytesToBots / sec),
    serverSentMbps: round((bytesToBots * 8) / sec / 1e6, 3),
    serverReceivedBytesPerSec: Math.round(bytesFromBots / sec),
    perBotSentBytesPerSec: Math.round(bytesToBots / sec / bots),
    ...(actions ? { actions } : {}),
  };
}

const round = (n: number, digits: number) => Math.round(n * 10 ** digits) / 10 ** digits;

/** Design estimate for a full room (docs/DESIGN.md): 1 to 2 Mbps upload. */
export const DESIGN_ESTIMATE_MBPS = { low: 1, high: 2 } as const;

export function formatReport(r: LoadReport): string {
  const verdict =
    r.serverSentMbps > DESIGN_ESTIMATE_MBPS.high
      ? "ABOVE the 1 to 2 Mbps design estimate"
      : r.serverSentMbps < DESIGN_ESTIMATE_MBPS.low
        ? "below the 1 to 2 Mbps design estimate"
        : "within the 1 to 2 Mbps design estimate";
  return [
    `Load test report (${r.bots} bots, ${r.durationSec}s)`,
    `  CPU           ${r.cpuPercent}% of one core`,
    `  Memory        ${r.peakRssMb} MB peak resident`,
    `  Bytes sent/s  ${r.serverSentBytesPerSec} B/s to all bots (${r.serverSentMbps} Mbps, ${verdict})`,
    `                ${r.perBotSentBytesPerSec} B/s per bot`,
    `  Bytes recv/s  ${r.serverReceivedBytesPerSec} B/s from all bots`,
    ...(r.actions ? [`  Slides        ${r.actions.slides}`, `  Picked up     ${listCounts(r.actions.pickups)}`, `  Used          ${listCounts(r.actions.uses)}`] : []),
  ].join("\n");
}

const listCounts = (c: Record<string, number>) => {
  const e = Object.entries(c).sort(([a], [b]) => a.localeCompare(b));
  return e.length ? e.map(([k, n]) => `${k} ${n}`).join(", ") : "none";
};
