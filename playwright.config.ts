import { defineConfig, devices } from "@playwright/test";

const CLIENT_PORT = 4173;

/** Smoke test: the built client against a local server. Run with `npm run e2e`. */
export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://localhost:${CLIENT_PORT}`,
    trace: "off",
    // The start-menu flyover stands still with reduced motion, which keeps software-rendered CI fast.
    reducedMotion: "reduce",
    // Headless Chromium has no GPU; software WebGL lets three.js start.
    launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
  },
  webServer: [
    {
      // Run from the package so tsx picks up its tsconfig (schema classes need useDefineForClassFields: false).
      command: "npx tsx src/index.ts",
      cwd: "packages/server",
      url: "http://localhost:2567/health",
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `npm run build -w @catchme/client && npm run preview -w @catchme/client -- --port ${CLIENT_PORT} --strictPort`,
      url: `http://localhost:${CLIENT_PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
