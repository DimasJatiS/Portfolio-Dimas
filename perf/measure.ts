import type { CDPSession, Page } from "@playwright/test";
import { type Profile } from "./profiles";

/**
 * Collectors run in the page from the first byte (addInitScript), so nothing that happens during load
 * is missed. Everything is read back with `readVitals`. Long Animation Frames (LoAF) tell *which*
 * script made a frame slow, which a plain long-task count cannot.
 */
function collectors() {
  type Shift = PerformanceEntry & { value: number; hadRecentInput: boolean };
  type LoAF = PerformanceEntry & {
    blockingDuration: number;
    scripts: { sourceURL: string; sourceFunctionName: string; invoker: string; duration: number }[];
  };
  type EventEntry = PerformanceEntry & { interactionId?: number; processingStart: number };
  const w = window as unknown as { __perf: Record<string, unknown> };
  const state = {
    lcp: 0,
    lcpElement: "",
    cls: 0,
    longTasks: [] as { start: number; duration: number }[],
    loafs: [] as { start: number; duration: number; blocking: number; scripts: string[] }[],
    interactions: [] as { name: string; duration: number; delay: number }[],
  };
  w.__perf = state;
  const observe = (type: string, cb: (list: PerformanceObserverEntryList) => void, extra: object = {}) => {
    try {
      new PerformanceObserver(cb).observe({ type, buffered: true, ...extra } as PerformanceObserverInit);
    } catch {
      /* entry type not supported by this browser */
    }
  };
  observe("largest-contentful-paint", (list) => {
    const last = list.getEntries().at(-1) as (PerformanceEntry & { element?: Element }) | undefined;
    if (!last) return;
    state.lcp = last.startTime;
    const el = last.element;
    state.lcpElement = el ? `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${el.className && typeof el.className === "string" ? `.${el.className.split(" ")[0]}` : ""}` : "";
  });
  observe("layout-shift", (list) => {
    for (const e of list.getEntries() as Shift[]) if (!e.hadRecentInput) state.cls += e.value;
  });
  observe("longtask", (list) => {
    for (const e of list.getEntries()) state.longTasks.push({ start: e.startTime, duration: e.duration });
  });
  observe("long-animation-frame", (list) => {
    for (const e of list.getEntries() as LoAF[])
      state.loafs.push({
        start: e.startTime,
        duration: e.duration,
        blocking: e.blockingDuration,
        scripts: e.scripts
          .filter((s) => s.duration > 10)
          .map((s) => `${s.invoker || s.sourceFunctionName || "?"} (${Math.round(s.duration)}ms) ${s.sourceURL.split("/").at(-1) ?? ""}`),
      });
  });
  observe(
    "event",
    (list) => {
      for (const e of list.getEntries() as EventEntry[])
        if (e.interactionId) state.interactions.push({ name: e.name, duration: e.duration, delay: e.processingStart - e.startTime });
    },
    { durationThreshold: 16 },
  );
}

export type Vitals = {
  lcp: number;
  lcpElement: string;
  fcp: number;
  cls: number;
  /** Total Blocking Time between FCP and the end of the measurement, like Lighthouse. */
  tbt: number;
  longTasks: number;
  worstLongTask: number;
  /** Slowest animation frames with their scripts: the first place to look when a budget fails. */
  worstFrames: { duration: number; blocking: number; scripts: string[] }[];
  inp: number;
};

export async function installCollectors(page: Page) {
  await page.addInitScript(collectors);
}

export async function readVitals(page: Page): Promise<Vitals> {
  return page.evaluate(() => {
    const s = (window as unknown as { __perf: Record<string, never> }).__perf as unknown as {
      lcp: number;
      lcpElement: string;
      cls: number;
      longTasks: { start: number; duration: number }[];
      loafs: { start: number; duration: number; blocking: number; scripts: string[] }[];
      interactions: { duration: number }[];
    };
    const fcp = performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0;
    const tbt = s.longTasks.filter((t) => t.start + t.duration > fcp).reduce((sum, t) => sum + Math.max(0, t.duration - 50), 0);
    return {
      lcp: Math.round(s.lcp),
      lcpElement: s.lcpElement,
      fcp: Math.round(fcp),
      cls: Number(s.cls.toFixed(4)),
      tbt: Math.round(tbt),
      longTasks: s.longTasks.length,
      worstLongTask: Math.round(Math.max(0, ...s.longTasks.map((t) => t.duration))),
      worstFrames: [...s.loafs]
        .sort((a, b) => b.duration - a.duration)
        .slice(0, 3)
        .map((f) => ({ duration: Math.round(f.duration), blocking: Math.round(f.blocking), scripts: f.scripts })),
      inp: Math.round(Math.max(0, ...s.interactions.map((i) => i.duration))),
    };
  });
}

/** Clears interaction/long-task history so a later step is measured on its own. */
export async function resetRuntime(page: Page) {
  await page.evaluate(() => {
    const s = (window as unknown as { __perf: { longTasks: unknown[]; loafs: unknown[]; interactions: unknown[]; cls: number } }).__perf;
    s.longTasks.length = 0;
    s.loafs.length = 0;
    s.interactions.length = 0;
    s.cls = 0;
  });
}

export async function throttle(page: Page, profile: Profile, { network = true } = {}): Promise<CDPSession> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: profile.cpu });
  if (network) {
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: profile.network.latency,
      downloadThroughput: profile.network.download,
      uploadThroughput: profile.network.upload,
    });
  }
  return cdp;
}

/** Bytes actually sent over the wire (compressed), by resource type. */
export async function trackTransfer(cdp: CDPSession) {
  await cdp.send("Network.enable");
  const types = new Map<string, string>();
  const totals = { js: 0, css: 0, image: 0, font: 0, document: 0, other: 0, requests: 0 };
  cdp.on("Network.responseReceived", (e) => types.set(e.requestId, e.type));
  cdp.on("Network.loadingFinished", (e) => {
    const t = types.get(e.requestId);
    const key = t === "Script" ? "js" : t === "Stylesheet" ? "css" : t === "Image" ? "image" : t === "Font" ? "font" : t === "Document" ? "document" : "other";
    totals[key] += e.encodedDataLength;
    totals.requests += 1;
  });
  return totals;
}

/**
 * Waits for the load event, then for a quiet network (no request for 1 s; Next keeps prefetching
 * links, so Playwright's `networkidle` can take its full timeout), then for an idle main thread.
 */
export async function settle(page: Page, ms = 1500) {
  await page.waitForLoadState("load");
  let inflight = 0;
  let last = Date.now();
  const up = () => ((inflight += 1), (last = Date.now()));
  const down = () => ((inflight = Math.max(0, inflight - 1)), (last = Date.now()));
  page.on("request", up);
  page.on("requestfinished", down);
  page.on("requestfailed", down);
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline && (inflight > 0 || Date.now() - last < 1000)) await page.waitForTimeout(100);
  page.off("request", up);
  page.off("requestfinished", down);
  page.off("requestfailed", down);
  await page.evaluate(
    (wait) =>
      new Promise<void>((resolve) => {
        const done = () => setTimeout(resolve, wait);
        if ("requestIdleCallback" in window) requestIdleCallback(done, { timeout: 5000 });
        else done();
      }),
    ms,
  );
}

/** "SwiftShader" etc. when WebGL has no GPU (CI machines): shader timings then measure the CPU. */
export async function webglRenderer(page: Page) {
  return page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    return gl && ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "none";
  });
}

export type ScrollStats = {
  frames: number;
  /** Average frames per second while scrolling. */
  fps: number;
  /** 95th percentile frame time (ms). 16.7 ms = 60 fps. */
  p95: number;
  /** Share of frames that took longer than 2 vsyncs (a visible stutter). */
  jank: number;
  longTasks: number;
  cls: number;
};

/**
 * Scrolls the whole page with a real input gesture (wheel on desktop, touch swipe on phones), so Lenis
 * and ScrollTrigger see the same events a person produces, and records every frame on the way.
 */
export async function scrollThrough(page: Page, cdp: CDPSession, { touch, speed = 1800 }: { touch: boolean; speed?: number }): Promise<ScrollStats> {
  await resetRuntime(page);
  await page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __rec: boolean };
    w.__frames = [];
    w.__rec = true;
    let last = performance.now();
    const loop = (t: number) => {
      w.__frames.push(t - last);
      last = t;
      if (w.__rec) requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  const height = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  const vp = page.viewportSize()!;
  // A single gesture is capped by the browser; scroll in chunks of about two screens.
  const chunk = vp.height * 2;
  for (let done = 0; done < height; done += chunk) {
    await cdp.send("Input.synthesizeScrollGesture", {
      x: Math.round(vp.width / 2),
      y: Math.round(vp.height / 2),
      yDistance: -Math.min(chunk, height - done),
      speed,
      gestureSourceType: touch ? "touch" : "mouse",
      repeatCount: 1,
    });
  }
  await page.waitForTimeout(800);
  const frames = await page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __rec: boolean };
    w.__rec = false;
    return w.__frames.slice(1);
  });
  const vitals = await readVitals(page);
  const sorted = [...frames].sort((a, b) => a - b);
  const total = frames.reduce((a, b) => a + b, 0);
  return {
    frames: frames.length,
    fps: Math.round((frames.length / total) * 1000 * 10) / 10,
    p95: Math.round(sorted[Math.floor(sorted.length * 0.95)] ?? 0),
    jank: Math.round((frames.filter((f) => f > 34).length / frames.length) * 1000) / 10,
    longTasks: vitals.longTasks,
    cls: vitals.cls,
  };
}

/**
 * Share of wall time the main thread was busy while nobody touches the page. A page that only sits
 * there should cost almost nothing; a runaway animation loop shows up here as heat and fan noise.
 */
export async function idleBusy(page: Page, cdp: CDPSession, ms = 3000) {
  await cdp.send("Performance.enable");
  const read = async () => {
    const { metrics } = await cdp.send("Performance.getMetrics");
    return metrics.find((m) => m.name === "TaskDuration")?.value ?? 0;
  };
  const before = await read();
  await page.waitForTimeout(ms);
  const after = await read();
  return Math.round(((after - before) / (ms / 1000)) * 1000) / 10; // percent
}

export async function heapMB(cdp: CDPSession) {
  await cdp.send("HeapProfiler.collectGarbage");
  const { usedSize } = await cdp.send("Runtime.getHeapUsage");
  return Math.round((usedSize / 1024 / 1024) * 10) / 10;
}
