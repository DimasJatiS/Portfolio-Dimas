import { expect, type TestInfo } from "@playwright/test";
import type { ProfileName } from "./profiles";

/**
 * Performance budgets. A test fails when a number goes over its budget, so a change that makes the
 * site heavier or janky is caught before it ships. Targets are the Core Web Vitals "good" thresholds
 * where those exist, otherwise the measured value plus headroom for slower CI machines.
 * Measured values and how to read them: docs/quality.md. Raise a limit only with a reason.
 */

export type LoadBudget = { lcp: number; fcp: number; cls: number; tbt: number; jsKB: number; totalKB: number };

export const load: Record<ProfileName, LoadBudget> = {
  // jsKB/totalKB: compressed bytes transferred before the page settles.
  "hp-kentang": { lcp: 2500, fcp: 1800, cls: 0.05, tbt: 500, jsKB: 320, totalKB: 1000 },
  "laptop-kentang": { lcp: 1200, fcp: 900, cls: 0.05, tbt: 300, jsKB: 320, totalKB: 1000 },
};

/** Whole home page scrolled with a real wheel/touch gesture. */
export const scroll: Record<ProfileName, { fps: number; jank: number; cls: number }> = {
  // jank: % of frames slower than two vsyncs (a visible stutter).
  "hp-kentang": { fps: 50, jank: 5, cls: 0.05 },
  "laptop-kentang": { fps: 40, jank: 10, cls: 0.05 },
};

/**
 * Main-thread busy time (%) while the page sits untouched, measured without CPU throttling. The lite
 * tier idles at 5-9% (GSAP ticker and Lenis run every frame), single readings reach 15%; a loop that
 * never stops shows up as 30-100%.
 */
export const idleBusy = 20;

/** Slowest response to a tap/click (ms); 200 ms is the INP "good" threshold. */
export const interaction = 200;

/** Heap growth (MB) after repeated language switches and full scrolls, after garbage collection. */
export const heapGrowthMB = 5;

/**
 * Problems the suite found on day one and that are not fixed yet. Each keeps CI green at today's
 * level (so it cannot get worse) while the report still prints the real target. Delete an entry
 * once the fix lands; the test then holds the target.
 */
export const knownGaps: Record<string, { limit: number; why: string }> = {
  "hp-kentang|load: home|lcp": {
    limit: 4000,
    why: "LCP is a letter of the hero name: the letters stay hidden until JS hydrates and GSAP reveals them (Hero.tsx M-01).",
  },
  "hp-kentang|load: home-id|lcp": { limit: 4800, why: "Same as home." },
  "hp-kentang|load: home|tbt": { limit: 1000, why: "Hydrating the whole home page is one 300-650 ms task." },
  "hp-kentang|load: home-id|tbt": { limit: 1200, why: "Same as home." },
  "laptop-kentang|load: home|lcp": { limit: 1700, why: "Same as the phone: the hero name waits for JS." },
  "laptop-kentang|load: home-id|lcp": { limit: 1800, why: "Same as home." },
  "laptop-kentang|load: home|tbt": { limit: 600, why: "Same as the phone: one long hydration task." },
  "laptop-kentang|load: home-id|tbt": { limit: 650, why: "Same as home." },
  "laptop-kentang|scroll|cls": {
    limit: 0.35,
    why: "Experience timeline rows open as they scroll in and push the rows below them (Experience.tsx). Not on mobile.",
  },
  "hp-kentang|interaction|inp": { limit: 1200, why: "Switching Night/Day restyles the whole page in one long task." },
  "laptop-kentang|interaction|inp": { limit: 900, why: "Same as the phone." },
};

/**
 * Checks one metric against its budget (or its known gap), soft so every metric of a test is
 * reported, and marks the test when it only passes because of a known gap.
 */
export function check(info: TestInfo, key: string, metric: string, value: number, target: number, report: object, kind: "max" | "min" = "max") {
  const gap = knownGaps[`${info.project.name}|${key}|${metric}`];
  const limit = gap?.limit ?? target;
  const pass = kind === "max" ? value <= limit : value >= limit;
  if (gap) info.annotations.push({ type: "known gap", description: `${metric} ${value} (target ${target}, allowed ${gap.limit}): ${gap.why}` });
  const message = `${metric} = ${value}, ${kind === "max" ? "max" : "min"} ${limit}${gap ? ` (known gap, target ${target})` : ""}\n${JSON.stringify(report, null, 2)}`;
  expect.soft(pass, message).toBe(true);
}
