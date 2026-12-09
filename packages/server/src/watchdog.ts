import { Worker } from "node:worker_threads";

export interface WatchdogOptions {
  /** Kill the process when the event loop has not run for this long (ms). */
  timeoutMs?: number;
  /** How often the event loop proves it is alive (ms). */
  intervalMs?: number;
}

/**
 * Exits the process when its event loop hangs, so the container's restart policy brings it back.
 * Docker only marks a hung container unhealthy; it never restarts it. A hung event loop can't run
 * its own timers, so the check runs in a worker thread, which can still kill the process. The
 * container must not run node as PID 1 (compose sets `init: true`), or SIGKILL is ignored.
 */
export function startWatchdog({ timeoutMs = 20_000, intervalMs = 1_000 }: WatchdogOptions = {}): () => void {
  const beat = new Float64Array(new SharedArrayBuffer(8));
  beat[0] = Date.now();
  const timer = setInterval(() => (beat[0] = Date.now()), intervalMs);
  timer.unref();
  const worker = new Worker(
    `
    const { workerData } = require("node:worker_threads");
    const { writeSync } = require("node:fs");
    const beat = new Float64Array(workerData.buffer);
    setInterval(() => {
      const stalled = Date.now() - beat[0];
      if (stalled > workerData.timeoutMs) {
        writeSync(2, "[watchdog] event loop stalled for " + stalled + " ms, exiting so the server restarts\\n");
        process.kill(process.pid, "SIGKILL");
      }
    }, workerData.intervalMs);
    `,
    // No inherited flags: the eval code is CommonJS whatever the parent was started with.
    { eval: true, execArgv: [], workerData: { buffer: beat.buffer, timeoutMs, intervalMs } },
  );
  worker.unref();
  return () => {
    clearInterval(timer);
    void worker.terminate();
  };
}
