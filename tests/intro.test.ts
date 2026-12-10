import { describe, expect, it } from "vitest";
import { bootScript } from "@/lib/motion/tier";
import { INTRO, introDrop, introDuration, introGlint, introGroup, introStart, shouldPlayIntro } from "@/lib/motion/intro";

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
describe("introGlint", () => {
  it("pasangan menyala bersamaan, gelombang luar ke tengah", () => {
    expect(introGlint(0, 7)).toEqual(introGlint(6, 7));
    const at = [0, 1, 2, 3].map((i) => introGlint(i, 7).at);
    at.slice(1).forEach((t, k) => expect(t).toBeGreaterThan(at[k]!));
  });
  it("mulai di 85% turunnya pilar", () => {
    expect(introGlint(0, 7).at).toBeCloseTo(0.2 + 0.9 * 0.85);
    expect(introGlint(2, 5).at).toBeCloseTo(0.44 + 1.05 * 0.85);
  });
  it("d sedikit lebih lama, dan durasi total tidak bertambah sampai d mendarat", () => {
    expect(introGlint(3, 7).duration).toBe(INTRO.glintLast);
    expect(introGlint(0, 7).duration).toBe(INTRO.glint);
    expect(introStart(3, 7) + introDuration(3, 7)).toBeCloseTo(1.61);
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
  it.each([{ tier: "still" as const }, { seen: true }, { hash: "#work" }])("skip untuk %o", (s) =>
    expect(shouldPlayIntro({ ...base, ...s })).toBe(false));
  it("?intro=1 memaksa main kecuali reduced motion", () => {
    expect(shouldPlayIntro({ ...base, seen: true, force: true })).toBe(true);
    expect(shouldPlayIntro({ ...base, tier: "still", force: true })).toBe(false);
  });
});

describe("bootScript", () => {
  it("decides the intro before paint", () => {
    expect(bootScript).toContain("shouldPlayIntro");
    expect(bootScript).toContain('"intro"');
  });
});
