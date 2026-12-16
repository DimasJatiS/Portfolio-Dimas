// Lighthouse CI (docs/quality.md). Mobile preset by default (Moto G Power, 4x CPU, Slow 4G, simulated);
// PERF_LH_PRESET=desktop for the desktop settings. Reports land in .lighthouse/ (ignored by git).
//   pnpm perf:lighthouse                                  local production build (`pnpm build` first)
//   PERF_LH_URL=https://dimasjatis.dev pnpm perf:lighthouse the live site, no local server
//
// Lighthouse's performance numbers swing with the machine that runs it (see `benchmarkIndex` in a
// report), so they only warn here; the hard gate for speed is the Playwright suite in perf/.
// Accessibility, best practices, SEO, layout shift and JS size do not depend on the machine: errors.
const PORT = 3112;
const desktop = process.env.PERF_LH_PRESET === "desktop";
const live = process.env.PERF_LH_URL?.replace(/\/$/, "");
const base = live ?? `http://127.0.0.1:${PORT}`;

// Lighthouse's desktop preset, spelled out. (Env names avoid the LHCI_ prefix: LHCI reads every
// LHCI_* variable as one of its own CLI options.)
const desktopSettings = {
  formFactor: "desktop",
  screenEmulation: { mobile: false, width: 1350, height: 940, deviceScaleFactor: 1, disabled: false },
  throttling: { rttMs: 40, throughputKbps: 10 * 1024, cpuSlowdownMultiplier: 1, requestLatencyMs: 0, downloadThroughputKbps: 0, uploadThroughputKbps: 0 },
  emulatedUserAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36",
};

module.exports = {
  ci: {
    collect: {
      ...(live ? {} : { startServerCommand: `pnpm exec next start -p ${PORT}`, startServerReadyPattern: "Ready" }),
      url: ["/", "/id", "/work", "/work/siakad", "/activities/pimnas-39"].map((p) => base + p),
      numberOfRuns: 3,
      settings: {
        ...(desktop ? desktopSettings : {}),
        onlyCategories: ["performance", "accessibility", "best-practices", "seo"],
        chromeFlags: "--no-sandbox --headless=new",
      },
    },
    assert: {
      aggregationMethod: "median-run",
      assertions: {
        "categories:performance": ["warn", { minScore: desktop ? 0.95 : 0.9 }],
        "largest-contentful-paint": ["warn", { maxNumericValue: desktop ? 1200 : 2500 }],
        "total-blocking-time": ["warn", { maxNumericValue: desktop ? 150 : 200 }],
        "cumulative-layout-shift": ["error", { maxNumericValue: 0.05 }],
        "resource-summary:script:size": ["error", { maxNumericValue: 330 * 1024 }],
        "categories:accessibility": ["error", { minScore: 0.95 }],
        "categories:best-practices": ["error", { minScore: 0.95 }],
        "categories:seo": ["error", { minScore: 0.9 }],
        // A local build points its canonical at the production domain, which Lighthouse calls invalid.
        ...(live ? {} : { canonical: "off" }),
      },
    },
    upload: { target: "filesystem", outputDir: `.lighthouse/${desktop ? "desktop" : "mobile"}` },
  },
};
