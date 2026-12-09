import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const watchdog = fileURLToPath(new URL("./watchdog.ts", import.meta.url));

/** Run a script in a fresh node (with tsx for TypeScript) and report how it ended. */
function runNode(script: string, timeoutMs: number): Promise<{ signal: NodeJS.Signals | null; code: number | null; ms: number }> {
  const started = Date.now();
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script], {
      cwd: fileURLToPath(new URL("..", import.meta.url)),
      stdio: "ignore",
    });
    const kill = setTimeout(() => child.kill("SIGTERM"), timeoutMs);
    child.on("exit", (code, signal) => {
      clearTimeout(kill);
      resolve({ code, signal, ms: Date.now() - started });
    });
  });
}

describe("watchdog", () => {
  it("kills a process whose event loop hangs", async () => {
    const r = await runNode(
      `const { startWatchdog } = await import(${JSON.stringify(watchdog)});
       startWatchdog({ timeoutMs: 300, intervalMs: 50 });
       setTimeout(() => { for (;;) {} }, 200);`,
      10_000,
    );
    expect(r.signal).toBe("SIGKILL");
  }, 15_000);

  it("leaves a healthy process alone and does not keep it running", async () => {
    const r = await runNode(
      `const { startWatchdog } = await import(${JSON.stringify(watchdog)});
       startWatchdog({ timeoutMs: 300, intervalMs: 50 });
       const t = setInterval(() => {}, 50);
       setTimeout(() => clearInterval(t), 1000);`,
      10_000,
    );
    expect(r.signal).toBeNull();
    expect(r.code).toBe(0);
  }, 15_000);
});
