import type { Tier } from "./tier";

// M-00 pillar preloader timing (seconds). textAt is measured from the last group's start; glintAt is
// the share of a column's drop after which its bronze glint sweeps the top edge.
export const INTRO = {
  hold: 0.2,
  stagger: 0.12,
  duration: 0.9,
  last: 1.05,
  ease: "power4.inOut",
  textAt: 0.35,
  glintAt: 0.85,
  glint: 0.6,
  glintLast: 0.75,
  pulse: 0.8,
  // The initials D J S glide from the middle of the screen to their places in the name.
  markAt: 0.2,
  mark: 1.15,
  // Longest the pillars wait, still covering the screen: for fonts, and (full tier) for the shader's first frame.
  fontMax: 0.4,
  shaderMax: 1.2,
} as const;

/** Outside-in pairs: 7 columns → [0,1,2,3,2,1,0]. */
export function introGroup(i: number, count: number): number {
  const mid = (count - 1) / 2;
  return mid - Math.abs(i - mid);
}

export function introStart(i: number, count: number): number {
  return INTRO.hold + introGroup(i, count) * INTRO.stagger;
}

const isLast = (i: number, count: number) => introGroup(i, count) === introGroup((count - 1) / 2, count);

/** Drop duration: the centre column (d) lands a little slower. */
export function introDuration(i: number, count: number): number {
  return isLast(i, count) ? INTRO.last : INTRO.duration;
}

/** When the column's glint starts, and how long it sweeps (d lingers as the closing beat). */
export function introGlint(i: number, count: number): { at: number; duration: number } {
  return {
    at: introStart(i, count) + introDuration(i, count) * INTRO.glintAt,
    duration: isLast(i, count) ? INTRO.glintLast : INTRO.glint,
  };
}

/** svh the overlay column travels so its top edge lands on the real column's top edge. */
export function introDrop(h: number): number {
  return 100 - h;
}

export type IntroSignals = { tier: Tier; seen: boolean; hash: string; force: boolean };

// Kept self-contained: it is also serialized into the inline head script.
export function shouldPlayIntro(s: IntroSignals): boolean {
  if (s.tier === "still") return false;
  if (s.force) return true;
  return !s.seen && !s.hash;
}
