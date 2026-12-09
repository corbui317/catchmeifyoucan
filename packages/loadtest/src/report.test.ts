import { describe, expect, it } from "vitest";
import { buildReport, formatReport } from "./report";

const MB = 1024 * 1024;

describe("buildReport", () => {
  const samples = [
    { at: 0, cpuMs: 1000, rssBytes: 100 * MB },
    { at: 5000, cpuMs: 1500, rssBytes: 130 * MB },
    { at: 10000, cpuMs: 3000, rssBytes: 120 * MB },
  ];

  it("derives cpu%, peak memory and bandwidth from samples and byte counts", () => {
    const r = buildReport({ bots: 8, samples, bytesToBots: 1_250_000, bytesFromBots: 100_000 });
    expect(r.durationSec).toBe(10);
    expect(r.cpuPercent).toBe(20); // 2000 ms CPU over 10 s
    expect(r.peakRssMb).toBe(130);
    expect(r.serverSentBytesPerSec).toBe(125_000);
    expect(r.serverSentMbps).toBe(1);
    expect(r.perBotSentBytesPerSec).toBe(15_625);
    expect(r.serverReceivedBytesPerSec).toBe(10_000);
  });

  it("rejects a single sample", () => {
    expect(() => buildReport({ bots: 8, samples: samples.slice(0, 1), bytesToBots: 0, bytesFromBots: 0 })).toThrow();
  });

  it("states whether bandwidth fits the design estimate", () => {
    const base = buildReport({ bots: 8, samples, bytesToBots: 1_250_000, bytesFromBots: 0 });
    expect(formatReport(base)).toContain("within");
    expect(formatReport({ ...base, serverSentMbps: 3 })).toContain("ABOVE");
  });
});
