import type { Tier } from "./tier";

// M-00 pillar preloader timing (seconds). textAt is measured from the last group's start.
export const INTRO = { hold: 0.2, stagger: 0.12, duration: 0.9, last: 1.05, ease: "power4.inOut", textAt: 0.35 } as const;

/** Outside-in pairs: 7 columns → [0,1,2,3,2,1,0]. */
export function introGroup(i: number, count: number): number {
  const mid = (count - 1) / 2;
  return mid - Math.abs(i - mid);
}

export function introStart(i: number, count: number): number {
  return INTRO.hold + introGroup(i, count) * INTRO.stagger;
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
