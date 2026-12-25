import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, test } from "@playwright/test";

// Headless Chromium stalls on the WebGL hero, so automated runs use the `still` tier;
// motion itself is measured in real Chrome (docs/motion.md).
test("home renders server-side text in English and Indonesian", async ({ page }) => {
  await page.goto("/?motion=still");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  // The visible name is split into aria-hidden letters; the accessible name is the plain text.
  await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName(/dimas jati satria/i);
  await expect(page.getByText("LONG LIVE LEARNER")).toHaveCount(0);
  for (const id of ["about", "work", "skills", "contact"]) await expect(page.locator(`#${id}`)).toBeAttached();

  await page.goto("/id?motion=still");
  await expect(page.locator("html")).toHaveAttribute("lang", "id");
  await expect(page.getByText("Lihat karya", { exact: false }).first()).toBeVisible();
});

test("still tier: no pins and no hidden hero text", async ({ page }) => {
  await page.goto("/?motion=still");
  await expect(page.locator("html")).toHaveAttribute("data-motion", "still");
  await expect(page.locator(".pin-spacer")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCSS("opacity", "1");
});

test("Night/Day choice persists across reloads without a flash", async ({ page, isMobile }) => {
  await page.goto("/?motion=still");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
  if (isMobile) await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("button", { name: "Day" }).first().click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "day");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "day");
});

test("language toggle keeps the page", async ({ page, isMobile }) => {
  await page.goto("/?motion=still");
  if (isMobile) await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("link", { name: "ID", exact: true }).click();
  await expect(page).toHaveURL(/\/id$/);
});

test("work and activities have index pages, and a case study offers related work", async ({ page }) => {
  await page.goto("/work?motion=still");
  const first = page.locator('main a[href*="/work/"]').first();
  const href = await first.getAttribute("href");
  await first.click();
  // The first visit to a case study can be slow under parallel load (on-demand render).
  await expect(page).toHaveURL(new RegExp(`${href}$`), { timeout: 15_000 });
  const related = page.locator("[data-card]");
  await expect(related.first()).toBeAttached();
  // Clicking another card selects it instead of navigating; the centre card opens it.
  // The neighbour is only partly inside the clipped strip, so click it without scrolling.
  const slug = await page.locator('li:has([data-card][aria-pressed="true"]) + li [data-card]').getAttribute("data-card");
  const other = page.locator(`[data-card="${slug}"]`);
  await other.dispatchEvent("click");
  await expect(other).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(new RegExp(`${href}$`));

  await page.goto("/id/activities?motion=still");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator('main a[href*="/activities/"]').first()).toBeAttached();
});

test("unknown pages return the localized 404", async ({ page }) => {
  const res = await page.goto("/id/does-not-exist?motion=still");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Jejaknya hilang" })).toBeVisible();
});

test("canonical points at the production domain in both languages", async ({ page }) => {
  for (const [path, url] of [["/", "https://www.dimasjatis.dev"], ["/id", "https://www.dimasjatis.dev/id"]] as const) {
    await page.goto(`${path}?motion=still`);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", url);
  }
});

test("security headers are set", async ({ request }) => {
  const res = await request.get("/");
  const h = res.headers();
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["strict-transport-security"]).toContain("max-age=");
});

for (const theme of ["night", "day"] as const) {
  test(`no serious axe violations (${theme})`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
    await page.goto("/?motion=still");
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
  });
}

test("featured cards keep their actions inside the viewport while pinned", async ({ page }) => {
  await page.goto("/?motion=still");
  const cards = page.locator("#work article[data-card]");
  const n = await cards.count();
  expect(n).toBeGreaterThan(0);
  for (let i = 0; i < n; i++) {
    const card = cards.nth(i);
    await card.locator("xpath=..").evaluate((li) => li.scrollIntoView({ block: "start" }));
    await page.waitForTimeout(300);
    const read = card.getByRole("link", { name: /Read case study/ });
    const box = (await read.boundingBox())!;
    const vh = page.viewportSize()!.height;
    expect(box.y + box.height, `card ${i} actions`).toBeLessThanOrEqual(vh);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
});

test("related work shows animated glyphs, not photos", async ({ page }) => {
  await page.goto("/work/siakad?motion=still");
  const cards = page.locator("[data-card]");
  expect(await cards.count()).toBeGreaterThan(3);
  await expect(cards.locator("img")).toHaveCount(0);
  await expect(cards.first().locator("svg.glyph")).toHaveCount(1);
  await expect(page.locator("[data-zoom] img")).toHaveCount(0);
});

// The timeline opens rows as they scroll past 60% of the viewport and keeps them open (no buttons).
const rows = (page: Page) => page.locator("#experience [data-row]");
const panel = (row: Locator) => row.locator('[role="region"]');
const centre = (row: Locator) => row.evaluate((el) => el.scrollIntoView({ block: "center" }));

test("timeline rows open as they scroll in, and keyboard focus opens a row", async ({ page }) => {
  await page.goto("/?motion=still");
  await expect(rows(page)).toHaveCount(6);
  const first = rows(page).first();
  await centre(first);
  await expect(panel(first)).toHaveAttribute("data-open");
  // Tabbing to a link in a closed row opens it, so keyboard users never land in hidden content.
  const linked = page.locator("#experience [data-row]:has(a)").last();
  await linked.locator("a").first().focus();
  await expect(panel(linked)).toHaveAttribute("data-open");
});

test("timeline still tier draws the whole line at once", async ({ page }) => {
  await page.goto("/?motion=still");
  await expect.poll(() => page.locator("[data-path-col]").evaluate((el) => (el as HTMLElement).style.getPropertyValue("--p"))).toBe("1");
});

test("timeline keeps every row open at the very bottom and later sections reachable", async ({ page }) => {
  await page.goto("/?motion=still");
  await expect(rows(page)).toHaveCount(6);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(page.locator('#experience [role="region"][data-open]')).toHaveCount(6);
  await page.locator("#contact").scrollIntoViewIfNeeded();
  await expect(page.locator("#contact")).toBeInViewport();
});

test("the cursor disc stays off an open timeline panel", async ({ page, isMobile }) => {
  test.skip(isMobile, "the disc only exists on fine pointers");
  await page.goto("/?motion=still");
  const disc = page.locator("[data-disc]");
  // Wait for hydration: the disc starts at scale(0) once its handlers are attached.
  await expect.poll(() => disc.evaluate((el) => el.style.transform)).toContain("scale(0");
  const row = page.locator("#experience [data-row]:has(a)").first();
  await centre(row);
  await expect(panel(row)).toHaveAttribute("data-open");
  await panel(row).locator("a").first().hover();
  await page.waitForTimeout(400);
  const scale = await disc.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a);
  expect(scale).toBe(0);
});

test("hover preview keeps the cover's own ratio and goes away when the page scrolls", async ({ page, isMobile }) => {
  test.skip(isMobile, "the preview only exists on fine pointers");
  await page.goto("/?motion=lite");
  const row = page.locator("li:has(> a[href$='/work/shardfall'])");
  const preview = page.locator("[data-follower]");
  // The preview (rightly) hides on every scroll, and lazy images shifting the layout can scroll the page
  // while it loads: re-enter the row until the page is still.
  await expect(async () => {
    await page.mouse.move(2, 2);
    await row.scrollIntoViewIfNeeded();
    await row.hover();
    await expect(preview).toHaveCSS("opacity", "1", { timeout: 2500 });
  }).toPass({ timeout: 40_000 });
  // Shardfall's cover is 1562×1600: it must not be cropped into a landscape box.
  const ratio = await preview.evaluate((el) => (el as HTMLElement).offsetWidth / (el as HTMLElement).offsetHeight);
  expect(Math.abs(ratio - 1562 / 1600)).toBeLessThan(0.03);
  // Fast scrolling moves the row away without any pointer event: the preview must still hide.
  await page.evaluate(() => window.dispatchEvent(new Event("scroll")));
  await expect(preview).toHaveCSS("opacity", "0");
});

test("featured covers and timeline photos are never cropped", async ({ page }) => {
  await page.goto("/?motion=still");
  const check = async (selector: string) => {
    const imgs = page.locator(selector);
    const n = await imgs.count();
    expect(n, selector).toBeGreaterThan(0);
    for (let i = 0; i < n; i++) {
      const img = imgs.nth(i);
      await img.scrollIntoViewIfNeeded();
      const [w, h] = await Promise.all([img.getAttribute("width"), img.getAttribute("height")]);
      expect(w && h, `${selector} #${i} needs width/height`).toBeTruthy();
      const box = (await img.boundingBox())!;
      expect(Math.abs(box.width / box.height - Number(w) / Number(h)), `${selector} #${i}`).toBeLessThan(0.03);
    }
  };
  await check("#work article[data-card] img[data-cover]");
  // Timeline photos load once their row has opened: scroll to the bottom so every row has.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(page.locator("#experience img[data-photo]").first()).toBeAttached();
  await check("#experience img[data-photo]");
});

// M-00 pillar preloader. Headless runs use `lite` (WebGL `full` stalls headless Chromium).
test("intro plays once per session and hands off to the hero", async ({ page }) => {
  await page.goto("/?motion=lite");
  expect(await page.evaluate(() => sessionStorage.getItem("intro"))).toBe("1");
  // Emulated phones hydrate slowly headless; this checks the handoff, not the speed.
  await expect(page.locator(".hero-intro")).toBeHidden({ timeout: 10_000 });
  await expect(page.locator("html")).not.toHaveAttribute("data-intro", "play");
  await expect(page.getByRole("heading", { level: 1 })).toHaveCSS("opacity", "1");
  await page.goto("/id?motion=lite");
  await expect(page.locator("html")).not.toHaveAttribute("data-intro", "play");
});

test("intro initials wait in the middle and land on the name", async ({ page }) => {
  // Records the last position of each gliding letter; the overlay is gone by the time the test can look.
  await page.addInitScript(() => {
    const w = window as unknown as { __marks: { first?: number[][]; last?: number[][] } };
    w.__marks = {};
    const pos = (s: string) => [...document.querySelectorAll(s)].map((e) => e.getBoundingClientRect()).map((r) => [r.x, r.y, r.width]);
    const look = () => {
      const p = pos("[data-intro-mark]");
      if (p.length === 3 && p[0]![2]! > 0) {
        w.__marks.first ??= p;
        w.__marks.last = p;
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await page.goto("/?motion=lite&intro=1");
  await expect(page.locator(".hero-intro")).toBeHidden({ timeout: 10_000 });
  const r = await page.evaluate(() => ({
    ...(window as unknown as { __marks: { first: number[][]; last: number[][] } }).__marks,
    name: [...document.querySelectorAll("[data-hero-name] [data-char]:first-child")].map((e) => {
      const b = e.getBoundingClientRect();
      return [b.x, b.y, b.width, Number(getComputedStyle(e).opacity)];
    }),
    vw: document.documentElement.clientWidth,
  }));
  expect(Math.abs((r.first[0]![0]! + r.first[2]![0]! + r.first[2]![2]!) / 2 - r.vw / 2)).toBeLessThan(2);
  r.name.forEach((n, i) => {
    for (const k of [0, 1, 2]) expect(Math.abs(r.last[i]![k]! - n[k]!), `letter ${i} axis ${k}`).toBeLessThan(1.5);
    expect(n[3]).toBe(1);
  });
});

test("no intro with reduced motion or a hash", async ({ page }) => {
  await page.goto("/?motion=still&intro=1");
  await expect(page.locator(".hero-intro")).toBeHidden();
  await page.goto("/?motion=lite#work");
  await expect(page.locator("html")).not.toHaveAttribute("data-intro", "play");
});

test("JS off: the overlay never shows", async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  await page.goto("/?motion=lite");
  await expect(page.locator(".hero-intro")).toBeHidden();
  await ctx.close();
});

test("app JS fails: the overlay clears by itself", async ({ page }) => {
  // Scripts only: the stylesheet lives in the same folder and carries the fallback.
  await page.route("**/_next/static/chunks/**/*.js", (r) => r.abort());
  await page.goto("/?motion=lite&intro=1");
  await expect(page.locator("html")).toHaveAttribute("data-intro", "play");
  // The 3 s fallback counts from the first painted frame, which a busy machine can delay by seconds.
  await page.locator(".hero-intro").evaluate((el) => Promise.all(el.getAnimations().map((a) => a.ready)));
  await expect(page.locator(".hero-intro")).toBeHidden({ timeout: 4500 });
});
