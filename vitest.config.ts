import { defineConfig } from "vitest/config";

export default defineConfig({
  // Colyseus calls process.send(); the default forks pool intercepts it, so use threads.
  test: {
    include: ["packages/*/src/**/*.test.ts"],
    pool: "threads",
    reporters: ["default", "./scripts/slow-test-reporter.ts"],
  },
});
