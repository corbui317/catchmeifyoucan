import { relative } from "node:path";
import type { Reporter, TestCase, TestModule } from "vitest/node";

/**
 * Fails the run when a passing test used more than half of its timeout.
 * A test that close to its limit times out on a busy CI runner, red main blocks the server
 * deploy, and the cause looks like a flake. Catch it here while it is only slow.
 * Fix a slow test by making it cheaper (e.g. one expect per loop, not per iteration); give it a
 * larger explicit timeout only when the work is genuinely heavy.
 */
const BUDGET = 0.5;
const DEFAULT_TIMEOUT_MS = 5_000;

export default class SlowTestReporter implements Reporter {
  private over: string[] = [];

  onTestCaseResult(test: TestCase): void {
    if (test.result().state !== "passed") return;
    // The public TestCase API does not expose a test's own timeout; the runner task behind it does.
    const timeout = (test as unknown as { task: { timeout?: number } }).task.timeout || DEFAULT_TIMEOUT_MS;
    const { duration } = test.diagnostic() ?? { duration: 0 };
    if (duration > timeout * BUDGET) {
      this.over.push(`${Math.round(duration)} ms of ${timeout} ms  ${test.fullName}  (${relative(process.cwd(), test.module.moduleId)})`);
    }
  }

  onTestRunEnd(_modules: ReadonlyArray<TestModule>): void {
    if (this.over.length === 0) return;
    console.error(`\nTests over ${BUDGET * 100}% of their timeout (see scripts/slow-test-reporter.ts):`);
    for (const line of this.over) console.error(`  ${line}`);
    process.exitCode = 1;
  }
}
