import { expect, type Page, test } from "@playwright/test";
import * as budget from "./budgets";
import { check } from "./budgets";
import { heapMB, idleBusy, installCollectors, readVitals, resetRuntime, scrollThrough, settle, throttle, webglRenderer } from "./measure";
import { type ProfileName, profiles } from "./profiles";

// What happens after the page has loaded: scrolling, sitting idle, tapping, staying open a while.
// Only the CPU is throttled here; the network does not change how smooth a frame is.

const open = async (page: Page, path: string) => {
  await installCollectors(page);
  await page.goto(path);
  await settle(page);
  return page.context().newCDPSession(page);
};
const profileOf = (name: string) => name as ProfileName;
const tierOf = (page: Page) => page.locator("html").getAttribute("data-motion");

// The tier a device picks for itself, plus `full` forced on the laptop: a 4-core laptop gets `lite`,
// but an 8-thread one with the same weak GPU gets the shader, so both must hold up.
const tiers = (p: ProfileName) => (p === "laptop-kentang" ? ["auto", "full"] : ["auto"]);
const url = (tier: string) => (tier === "auto" ? "/" : `/?motion=${tier}`);

for (const tier of ["auto", "full"]) {
  test(`scroll: whole home page (${tier})`, async ({ page, isMobile }, info) => {
    const p = profileOf(info.project.name);
    test.skip(!tiers(p).includes(tier), "tier not used on this device");
    await open(page, url(tier));
    const cdp = await throttle(page, profiles[p], { network: false });
    const stats = await scrollThrough(page, cdp, { touch: isMobile });
    const v = await readVitals(page);
    const report = { profile: profiles[p].label, tier: await tierOf(page), ...stats };
    await info.attach("metrics.json", { body: JSON.stringify(report, null, 2), contentType: "application/json" });
    const detail = { ...report, worstFrames: v.worstFrames };
    const limits = budget.scroll[p];
    check(info, "scroll", "fps", stats.fps, limits.fps, detail, "min");
    check(info, "scroll", "jank", stats.jank, limits.jank, detail);
    check(info, "scroll", "cls", stats.cls, limits.cls, detail);
  });
}

// A page left open in a tab should cost almost nothing: a runaway loop shows up here as heat, fan
// noise and a drained battery. Measured unthrottled, as a share of this machine's main thread.
const spots = ["top", "about", "work", "skills", "experience", "contact"] as const;
for (const tier of ["auto", "full", "still"]) {
  test(`idle: page left open costs almost no CPU (${tier})`, async ({ page }, info) => {
    const p = profileOf(info.project.name);
    test.skip(tier === "full" && !tiers(p).includes(tier), "tier not used on this device");
    if (tier === "still") await page.emulateMedia({ reducedMotion: "reduce" });
    const cdp = await open(page, tier === "still" ? "/" : url(tier));
    const renderer = await webglRenderer(page);
    const softwareGL = /swiftshader|llvmpipe|software/i.test(renderer);
    await page.waitForTimeout(2500); // let the intro finish
    const busy: Record<string, number> = {};
    for (const spot of spots) {
      if (spot === "top") await page.evaluate(() => window.scrollTo(0, 0));
      else await page.locator(`#${spot}`).evaluate((el) => el.scrollIntoView({ block: "center" }));
      await page.waitForTimeout(1200);
      busy[spot] = await idleBusy(page, cdp, 2500);
    }
    const report = { profile: profiles[p].label, tier: await tierOf(page), canvas: await page.locator("canvas").count(), renderer, ...busy };
    await info.attach("metrics.json", { body: JSON.stringify(report, null, 2), contentType: "application/json" });
    if (tier === "still") expect(report.canvas, "reduced motion must not start the shader").toBe(0);
    for (const spot of spots) {
      // Without a GPU the shader is drawn by the CPU, which says nothing about a real laptop.
      if (report.canvas && softwareGL && (spot === "top" || spot === "about")) continue;
      check(info, "idle", spot, busy[spot]!, budget.idleBusy, report);
    }
  });
}

test("taps and clicks answer within 200 ms (Night/Day)", async ({ page, isMobile }, info) => {
  const p = profileOf(info.project.name);
  await open(page, "/");
  await throttle(page, profiles[p], { network: false });
  await resetRuntime(page);
  for (let i = 0; i < 2; i++) {
    if (isMobile) {
      await page.getByRole("button", { name: "Menu" }).click();
      await page.waitForTimeout(600);
    }
    await page.getByRole("button", { name: /Day|Night/ }).first().click();
    await page.waitForTimeout(1000);
    if (isMobile) {
      await page.keyboard.press("Escape");
      await page.waitForTimeout(600);
    }
  }
  const v = await readVitals(page);
  const report = { profile: profiles[p].label, inp: v.inp, longTasks: v.longTasks, worstLongTask: v.worstLongTask };
  await info.attach("metrics.json", { body: JSON.stringify(report, null, 2), contentType: "application/json" });
  check(info, "interaction", "inp", v.inp, budget.interaction, { ...report, worstFrames: v.worstFrames });
});

test("no leaks: switching language and scrolling repeatedly keeps memory flat", async ({ page, isMobile }, info) => {
  const p = profileOf(info.project.name);
  const cdp = await open(page, "/");
  const go = async (label: "ID" | "EN", expected: RegExp) => {
    if (isMobile) await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("link", { name: label, exact: true }).first().click();
    await expect(page).toHaveURL(expected);
    await settle(page, 300);
  };
  const round = async () => {
    await go("ID", /\/id$/);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(400);
    await page.evaluate(() => window.scrollTo(0, 0));
    await go("EN", /:\d+\/?$/);
  };
  await round(); // warm-up: lazy chunks and caches load once and stay
  const start = await heapMB(cdp);
  for (let i = 0; i < 4; i++) await round();
  const end = await heapMB(cdp);
  const report = {
    profile: profiles[p].label,
    heapStartMB: start,
    heapEndMB: end,
    growthMB: Math.round((end - start) * 10) / 10,
    canvases: await page.locator("canvas").count(),
  };
  await info.attach("metrics.json", { body: JSON.stringify(report, null, 2), contentType: "application/json" });
  check(info, "memory", "growthMB", report.growthMB, budget.heapGrowthMB, report);
  expect.soft(report.canvases, "WebGL canvases left behind after navigation").toBeLessThanOrEqual(1);
});
