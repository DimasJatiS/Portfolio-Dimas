import { devices } from "@playwright/test";

/**
 * Device profiles for the performance suite. CPU throttling is relative to the machine running the
 * tests, so the same profile is harsher on a fast laptop than on a CI runner; the budgets in
 * `budgets.ts` leave headroom for that. Network numbers match Lighthouse's "Slow 4G" preset.
 */
export type Profile = {
  /** Shown in reports. */
  label: string;
  /** CDP `Emulation.setCPUThrottlingRate`: how many times slower than the machine running the tests. */
  cpu: number;
  network: { latency: number; download: number; upload: number };
};

const kbps = (n: number) => (n * 1024) / 8;

export const slow4g = { latency: 150, download: kbps(1638.4), upload: kbps(750) };
export const broadband = { latency: 40, download: kbps(10 * 1024), upload: kbps(5 * 1024) };

export const profiles = {
  // A cheap Android phone (Moto G / Redmi class) on a weak 4G signal; 4× is Lighthouse mobile.
  "hp-kentang": { label: "HP kentang (CPU 4×, Slow 4G)", cpu: 4, network: slow4g },
  // A 4-8 GB laptop with integrated graphics on home Wi-Fi.
  "laptop-kentang": { label: "Laptop kentang (CPU 3×, 10 Mbps)", cpu: 3, network: broadband },
} satisfies Record<string, Profile>;

export type ProfileName = keyof typeof profiles;

export const projectDevices = {
  "hp-kentang": { ...devices["Moto G4"], viewport: { width: 412, height: 823 }, deviceScaleFactor: 2.625 },
  "laptop-kentang": { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 },
} as const;
