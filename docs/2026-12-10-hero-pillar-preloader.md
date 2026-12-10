# Hero Pillar Preloader Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Saat home dibuka, layar mulai tertutup penuh, lalu 7 pilar hero turun ke posisi aslinya berpasangan dari luar ke tengah (a+g, b+f, c+e, lalu d), saling tumpang-tindih, dan berakhir tepat di hero yang sudah ada tanpa sambungan yang kelihatan.

**Pembacaan request:** "cd" dan "terakhir f" dibaca sebagai typo untuk **c+e** lalu **d** (pilar tengah). Urutan: `a+g → b+f → c+e → d`. Di mobile (5 pilar) urutannya `a+e → b+d → c`.

**Architecture:** Overlay `HeroIntro` berisi salinan geometri pilar (`COLUMNS`), tiap pilar setinggi layar penuh, dirender di HTML server supaya tidak ada flash. Script boot sebelum paint memutuskan main/skip (`data-intro="play"`). Satu timeline GSAP di `Hero.tsx` menggeser tiap pilar overlay `translateY` dari `0` ke `(100 − h)svh`, jadi tepi atasnya mendarat persis di tepi atas pilar asli; setelah itu overlay dilepas dan yang tersisa adalah hero asli. Reveal nama (M-01/M-02) dipindah ke dalam timeline yang sama.

**Tech Stack:** Next.js 16, React 19, GSAP 3.15 (`@gsap/react`), Tailwind 4, Vitest 5, Playwright 1.65.

**Spec:** request Dimas di thread ini + screenshot hero (`dimasjatis.dev`). Geometri pilar: `components/sections/Hero.tsx` (`COLUMNS`, `COLUMNS_SM`). Aturan gerak: `docs/motion.md`.

## Kenapa pendekatan ini

- Pilar asli tidak bisa dipakai langsung: elemen yang sama sudah dianimasikan `yPercent` oleh scroll zoom (M-06), dan tingginya `h svh`, jadi tidak bisa menutup layar penuh tanpa mengubah matematika zoom. Overlay terpisah dengan geometri identik membuat handoff tidak terlihat dan zoom tidak tersentuh.
- Hanya `transform` yang dianimasikan (tanpa height/top), 7 div tanpa gambar, satu timeline. Tidak ada layout atau paint per frame, jadi tidak ngelag bahkan di tier `lite`.
- Tidak menunggu network. Preloader ini koreografi, bukan progress bar: total sekitar 1,6 detik lalu selesai, supaya LCP (sekarang 1,94 dtk, target < 2,5) tetap aman.

## Global Constraints

- Urutan grup: index pilar `i` dari `n` pilar masuk grup `mid − |i − mid|`, `mid = (n − 1) / 2`. 7 pilar → `[0,1,2,3,2,1,0]`, 5 pilar → `[0,1,2,1,0]`.
- Timing (detik): `hold 0.2`, `stagger 0.12` antar grup, `duration 0.9`, grup terakhir (d) `1.05`, ease `power4.inOut`. Reveal nama mulai di awal grup terakhir + `0.35`.
- Overlay pakai `bg-surface` + `border-t` yang sama dengan pilar asli. Night = hitam (sesuai request), Day = putih, karena warna harus sama dengan pilar asli supaya handoff mulus.
- Z-order: header `z-50` < overlay `z-[55]` < `.grain` `z-60` (grain tetap terlihat di atas overlay).
- Overlay `top-0 h-[100svh]`, bukan `inset-0`, supaya sama persis dengan `.sticky-frame` (100svh) di mobile.
- Sekali per sesi tab: flag `sessionStorage["intro"] = "1"`. Pindah bahasa `/` ↔ `/id` tidak mengulang.
- Tidak main di tier `still` (reduced motion), saat URL punya `#hash`, dan saat sudah pernah main di sesi ini. `?intro=1` memaksa main (untuk dev/test).
- Hanya `transform`; `will-change: transform` hanya selama timeline berjalan.

## Review Focus

1. **Reload saat halaman sudah ter-scroll** (browser memulihkan scrollY setelah boot): overlay fixed akan tidak sejajar dengan pilar yang ikut scroll. Harapan: kalau `scrollY > 0` saat timeline dibuat, overlay langsung dilepas tanpa animasi. Test di Task 4.
2. **User scroll/tekan tombol/sentuh selama intro:** pilar asli mulai di-scrub zoom sementara overlay masih turun. Harapan: input pertama mempercepat timeline ke akhir (`progress(1)`), tidak ada frame yang tidak sejajar. Test di Task 4.
3. **JS gagal atau hydration error:** overlay tidak boleh menutup situs selamanya. Harapan: fallback CSS menghilangkan overlay di 3 detik. Test di Task 2.
4. **Day theme:** overlay putih dan cocok dengan pilar Day, tanpa kilatan hitam. Test di Task 3.
5. **Viewport mobile (5 pilar) vs desktop (7):** hanya set yang terlihat yang dianimasikan, dan urutannya benar untuk 5 pilar. Test di Task 1 (urutan) dan Task 5 (e2e mobile project).

---

### Task 1: Logika intro murni (urutan, jarak, keputusan main)

**Files:**
- Create: `lib/motion/intro.ts`
- Create: `lib/hero-columns.ts` (pindahkan `COLUMNS`, `COLUMNS_SM` dari `Hero.tsx`, tanpa ubah nilai)
- Modify: `components/sections/Hero.tsx` (import dari `lib/hero-columns.ts`)
- Test: `tests/intro.test.ts`

**Interfaces:**
- Produces:
  - `export const COLUMNS: { h: number; drop: number }[]`, `export const COLUMNS_SM` (di `lib/hero-columns.ts`)
  - `export const INTRO = { hold: 0.2, stagger: 0.12, duration: 0.9, last: 1.05, ease: "power4.inOut", textAt: 0.35 } as const`
  - `export function introGroup(i: number, count: number): number`
  - `export function introStart(i: number, count: number): number` → `INTRO.hold + introGroup(i, count) * INTRO.stagger`
  - `export function introDrop(h: number): number` → `100 - h` (satuan svh)
  - `export type IntroSignals = { tier: Tier; seen: boolean; hash: string; force: boolean }`
  - `export function shouldPlayIntro(s: IntroSignals): boolean` — self-contained (tanpa import/closure) karena diserialisasi ke boot script, sama seperti `detectTier`.

- [ ] **Step 1: Tulis test yang gagal**

```ts
describe("introGroup", () => {
  it("7 pilar: luar ke tengah", () =>
    expect([0, 1, 2, 3, 4, 5, 6].map((i) => introGroup(i, 7))).toEqual([0, 1, 2, 3, 2, 1, 0]));
  it("5 pilar (mobile)", () =>
    expect([0, 1, 2, 3, 4].map((i) => introGroup(i, 5))).toEqual([0, 1, 2, 1, 0]));
});
describe("introStart", () => {
  it("pasangan mulai bersamaan, grup berikutnya 0,12 dtk kemudian", () => {
    expect(introStart(0, 7)).toBe(introStart(6, 7));
    expect(introStart(1, 7) - introStart(0, 7)).toBeCloseTo(0.12);
    expect(introStart(3, 7)).toBeCloseTo(0.56);
  });
});
describe("introDrop", () => {
  it("tepi atas mendarat di tinggi pilar asli", () => {
    expect(introDrop(62)).toBe(38);
    expect(introDrop(26)).toBe(74);
  });
});
describe("shouldPlayIntro", () => {
  const base = { tier: "full", seen: false, hash: "", force: false } as const;
  it("main pertama kali di full dan lite", () => {
    expect(shouldPlayIntro(base)).toBe(true);
    expect(shouldPlayIntro({ ...base, tier: "lite" })).toBe(true);
  });
  it.each([{ tier: "still" }, { seen: true }, { hash: "#work" }])("skip untuk %o", (s) =>
    expect(shouldPlayIntro({ ...base, ...s })).toBe(false));
  it("?intro=1 memaksa main kecuali reduced motion", () => {
    expect(shouldPlayIntro({ ...base, seen: true, force: true })).toBe(true);
    expect(shouldPlayIntro({ ...base, tier: "still", force: true })).toBe(false);
  });
});
```

- [ ] **Step 2:** `pnpm vitest run tests/intro.test.ts` → FAIL (module not found)
- [ ] **Step 3:** Implementasi fungsi di atas. `introGroup` = `mid - Math.abs(i - mid)` dengan `mid = (count - 1) / 2`.
- [ ] **Step 4:** `pnpm vitest run tests/intro.test.ts && pnpm typecheck` → PASS
- [ ] **Step 5:** Commit `feat(hero): intro order and play decision`

### Task 2: Keputusan sebelum paint + fallback CSS

**Files:**
- Modify: `lib/motion/tier.ts` (`boot` menerima `shouldPlayIntro` sebagai argumen kedua; `bootScript` menyerialisasi keduanya)
- Modify: `app/globals.css` (state awal + fallback)
- Test: `tests/intro.test.ts`

**Interfaces:**
- Consumes: `shouldPlayIntro` (Task 1)
- Produces: atribut `html[data-intro="play"]` sebelum paint; CSS class `.hero-intro`.

- [ ] **Step 1: Test** `bootScript` memuat keduanya: `expect(bootScript).toContain("shouldPlayIntro")` dan `expect(bootScript).toContain('"intro"')`.
- [ ] **Step 2:** Jalankan → FAIL.
- [ ] **Step 3:** Di `boot`, setelah `d.dataset.motion`: baca `sessionStorage.getItem("intro") === "1"` dalam `try` (gagal = anggap `seen: true`, tidak main), `force` dari `?intro=1`, `hash` dari `location.hash`, `tier` = `d.dataset.motion`. Kalau main: set `d.dataset.intro = "play"` lalu `sessionStorage.setItem("intro", "1")`.
- [ ] **Step 4:** CSS:
  - `.hero-intro { display: none }`
  - `:root[data-intro="play"] .hero-intro { display: block; animation: intro-fallback 0.3s 3s forwards }`
  - `@keyframes intro-fallback { to { opacity: 0; visibility: hidden } }`
  - Timeline (Task 4) set `animation: none` di overlay saat mulai, sama seperti pola `reveal-fallback` yang sudah ada.
- [ ] **Step 5:** `pnpm vitest run tests/intro.test.ts && pnpm typecheck` → PASS. Commit `feat(hero): decide intro before first paint`

### Task 3: Markup overlay `HeroIntro`

**Files:**
- Create: `components/sections/HeroIntro.tsx` (server component, tanpa hook)
- Modify: `components/sections/Hero.tsx` (render `<HeroIntro />` di luar `.sticky-frame`, di dalam `<section>`)

**Interfaces:**
- Consumes: `COLUMNS`, `COLUMNS_SM`
- Produces: `export function HeroIntro(): JSX.Element`; tiap pilar overlay punya `data-intro-col={introGroup(i, n)}` dan `style.--drop = "${introDrop(h)}svh"`; set desktop dalam wrapper `[data-intro-set="lg"]` (`hidden sm:block`), mobile `[data-intro-set="sm"]` (`sm:hidden`).

- [ ] **Step 1:** Wrapper: `aria-hidden`, `className="hero-intro pointer-events-none fixed inset-x-0 top-0 z-[55] h-[100svh] overflow-clip"`. Tanpa background sendiri (pilar yang menutup layar).
- [ ] **Step 2:** Tiap pilar: `absolute top-0 h-[100svh] bg-surface border-t ...` dengan `left` dan `width` memakai rumus yang **persis** sama dengan pilar asli (`${(i*100)/n}%`, `calc(${100/n}% + 1px)`) dan warna border yang sama (`color-mix(in_srgb,var(--fg)_30%,transparent)`). Tanpa glint.
- [ ] **Step 3: Cek visual handoff** dengan `?intro=1&motion=lite`, dan di DevTools set manual `transform: translateY(var(--drop))` pada semua pilar overlay: tepi atas harus menimpa garis pilar asli tanpa celah 1px, di Night dan Day, lebar 375 dan 1440. Screenshot keduanya.
- [ ] **Step 4:** `pnpm lint && pnpm typecheck` → PASS. Commit `feat(hero): intro overlay markup`

### Task 4: Timeline, handoff, dan guard

**Files:**
- Modify: `components/sections/Hero.tsx` (blok `useGSAP`)

**Interfaces:**
- Consumes: `INTRO`, `introStart` (Task 1), `data-intro` (Task 2), markup Task 3.

- [ ] **Step 1:** Kalau `dataset.intro !== "play"`: jalankan reveal M-01/M-02 seperti sekarang, selesai.
- [ ] **Step 2:** Kalau main: `const intro = q(".hero-intro")[0]`; pilih set yang terlihat (`isMobile() ? "sm" : "lg"`). Kalau `window.scrollY > 0`, langsung `finish()` (Review Focus 1).
- [ ] **Step 3:** Bangun satu `gsap.timeline({ paused: true, onComplete: finish })`. `gsap.set(intro, { animation: "none" })`. Untuk tiap pilar: `tl.to(col, { y: () => (introDrop(h) / 100) * frameHeight, duration, ease }, start)`, dengan `frameHeight` = tinggi `.sticky-frame` dalam px (diukur sekali, = 100svh), supaya nilai akhirnya identik dengan posisi pilar asli tanpa bergantung pada dukungan unit `svh` di GSAP. `duration` = `INTRO.last` untuk grup terakhir, `INTRO.duration` lainnya; `start` = `introStart(i, n)`.
- [ ] **Step 4:** Pindahkan reveal nama dan item ke timeline ini di posisi `introStart(mid, n) + INTRO.textAt` (bukan tween terpisah lagi). Mulai `tl.play()` setelah `document.fonts.ready` atau 400 ms, mana yang duluan (`Promise.race`), supaya font lambat tidak menahan layar hitam.
- [ ] **Step 5:** `finish()`: hapus `data-intro` dari `<html>` (overlay jadi `display:none` lewat CSS, tanpa re-render React), lepas listener input.
- [ ] **Step 6:** Fast-forward (Review Focus 2): `wheel`, `touchstart`, `keydown`, `pointerdown` dengan `{ once: true, passive: true }` → `tl.progress(1)`. Lepas di `finish()` dan di cleanup `useGSAP`.
- [ ] **Step 7:** `will-change: transform` di-set di awal timeline dan dibersihkan di `finish()` (`clearProps`).
- [ ] **Step 8:** Verifikasi manual dengan `?intro=1` di `full` dan `lite`: (a) urutan a+g, b+f, c+e, d terlihat bertumpuk, (b) tidak ada lompatan saat overlay hilang, (c) reload di tengah halaman tidak memperlihatkan overlay, (d) scroll di tengah intro langsung selesai tanpa pilar miring. `pnpm check` → PASS. Commit `feat(hero): staggered pillar preloader`

### Task 5: E2E, ukur performa, dokumentasi

**Files:**
- Modify: `e2e/site.spec.ts`
- Modify: `docs/motion.md` (baris M-00 di tabel Kode gerak + hasil ukur)

- [ ] **Step 1: Test e2e** (tier `lite` karena headless macet di WebGL `full`):

```ts
test("intro plays once per session and hands off to the hero", async ({ page }) => {
  await page.goto("/?motion=lite");
  await expect(page.locator("html")).toHaveAttribute("data-intro", "play");
  await expect(page.locator(".hero-intro")).toBeHidden({ timeout: 3000 });
  await expect(page.getByRole("heading", { level: 1 })).toHaveCSS("opacity", "1");
  await page.goto("/id?motion=lite");
  await expect(page.locator("html")).not.toHaveAttribute("data-intro", "play");
});
test("no intro with reduced motion or a hash", async ({ page }) => {
  await page.goto("/?motion=still&intro=1");
  await expect(page.locator(".hero-intro")).toBeHidden();
  await page.goto("/?motion=lite#work");
  await expect(page.locator("html")).not.toHaveAttribute("data-intro", "play");
});
test("JS off: overlay clears by itself", async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  // boot script tidak jalan tanpa JS, jadi overlay tidak pernah tampil
  const page = await ctx.newPage();
  await page.goto("/?motion=lite");
  await expect(page.locator(".hero-intro")).toBeHidden();
});
```

  Untuk fallback "JS jalan tapi hydration gagal", tambah test yang memblokir chunk `/_next/static/chunks/*` lewat `page.route` lalu cek `.hero-intro` hilang dalam 3,5 dtk.
- [ ] **Step 2:** `pnpm test:e2e --trace off -g intro` → PASS di project desktop dan mobile.
- [ ] **Step 3: Ukur** (build produksi, Chrome asli, seperti tabel di `docs/motion.md`): trace Performance selama intro dengan `?motion=full&intro=1` → 0 long task, tidak ada Layout/Paint per frame di pilar; LCP mobile Slow 4G + CPU 4× tetap < 2,5 dtk; CLS 0.
- [ ] **Step 4:** Tambah baris `M-00 | HeroIntro.tsx + Hero.tsx | Pilar overlay turun luar→tengah, stagger 0,12 dtk, sekali per sesi` dan hasil ukur ke `docs/motion.md`. Commit `docs(motion): pillar preloader`
