import { defineConfig } from "@playwright/test";
import { projectDevices } from "./perf/profiles";

// Performance suite (docs/quality.md): runs serially against a production build so measurements do
// not fight each other for the CPU. `pnpm build` first.
const PORT = 3111;
export default defineConfig({
  testDir: "perf",
  testMatch: "**/*.perf.ts",
  timeout: 180_000,
  workers: 1,
  fullyParallel: false,
  // A noisy neighbour on a shared CI machine can spoil one run; a real regression fails twice.
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["./perf/reporter.ts"], ["html", { open: "never", outputFolder: "perf-report" }]],
  outputDir: "test-results/perf",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "off",
    // Full Chromium in new headless mode renders like desktop Chrome (the default headless shell
    // skips parts of the compositor, which flatters frame times). PERF_CHROMIUM points at a local build.
    channel: "chromium",
    launchOptions: process.env.PERF_CHROMIUM ? { executablePath: process.env.PERF_CHROMIUM } : {},
  },
  projects: [
    { name: "hp-kentang", use: projectDevices["hp-kentang"] },
    { name: "laptop-kentang", use: projectDevices["laptop-kentang"] },
  ],
  webServer: {
    command: `pnpm exec next start -p ${PORT}`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: !process.env.CI,
  },
});
