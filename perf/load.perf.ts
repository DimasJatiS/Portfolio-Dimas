import { type Browser, test } from "@playwright/test";
import { check, load } from "./budgets";
import { installCollectors, readVitals, settle, throttle, trackTransfer } from "./measure";
import { pages } from "./pages";
import { type ProfileName, profiles } from "./profiles";

// First visit with an empty cache on a throttled CPU and network: what a new visitor gets.
// One page load is noisy (a single hydration task can swing TBT by 300 ms), so each page is loaded
// PERF_RUNS times (default 3) in a fresh context and the median is checked. `pnpm perf:bench` uses more.
const RUNS = Math.max(1, Number(process.env.PERF_RUNS ?? 3));
const metrics = ["lcp", "fcp", "cls", "tbt", "jsKB", "totalKB", "longTasks", "worstLongTask", "requests"] as const;
type Sample = Record<(typeof metrics)[number], number> & { lcpElement: string; tier: string | null };

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : Math.round(((s[m - 1]! + s[m]!) / 2) * 10000) / 10000;
};

async function measureOnce(browser: Browser, use: object, profileName: ProfileName, path: string): Promise<Sample> {
  const context = await browser.newContext(use);
  const page = await context.newPage();
  await installCollectors(page);
  const cdp = await throttle(page, profiles[profileName]);
  const bytes = await trackTransfer(cdp);
  await page.goto(path);
  await settle(page);
  const v = await readVitals(page);
  const sample = {
    tier: await page.locator("html").getAttribute("data-motion"),
    lcpElement: v.lcpElement,
    lcp: v.lcp,
    fcp: v.fcp,
    cls: v.cls,
    tbt: v.tbt,
    longTasks: v.longTasks,
    worstLongTask: v.worstLongTask,
    jsKB: Math.round(bytes.js / 1024),
    totalKB: Math.round((bytes.js + bytes.css + bytes.image + bytes.font + bytes.document + bytes.other) / 1024),
    requests: bytes.requests,
  };
  await context.close();
  return sample;
}

for (const { name, path } of pages) {
  test(`load: ${name}`, async ({ browser }, info) => {
    const profileName = info.project.name as ProfileName;
    const { baseURL, viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = info.project.use;
    const use = { baseURL, viewport, userAgent, deviceScaleFactor, isMobile, hasTouch };
    const samples: Sample[] = [];
    for (let i = 0; i < RUNS; i++) samples.push(await measureOnce(browser, use, profileName, path));
    const medians = Object.fromEntries(metrics.map((m) => [m, median(samples.map((s) => s[m]))])) as Record<(typeof metrics)[number], number>;
    const report = {
      profile: profiles[profileName].label,
      runs: RUNS,
      tier: samples[0]!.tier,
      lcpElement: samples[0]!.lcpElement,
      ...medians,
      // Spread between the best and worst run, to tell a real change from noise.
      lcpRange: `${Math.min(...samples.map((s) => s.lcp))}-${Math.max(...samples.map((s) => s.lcp))}`,
      tbtRange: `${Math.min(...samples.map((s) => s.tbt))}-${Math.max(...samples.map((s) => s.tbt))}`,
    };
    await info.attach("metrics.json", { body: JSON.stringify(report, null, 2), contentType: "application/json" });
    const limits = load[profileName];
    for (const metric of ["lcp", "fcp", "cls", "tbt", "jsKB", "totalKB"] as const) check(info, `load: ${name}`, metric, report[metric], limits[metric], report);
  });
}
