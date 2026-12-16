// Compares two runs of the performance suite (perf-results/metrics.json) metric by metric.
//   node scripts/perf-compare.mjs [current=perf-results/metrics.json] [baseline=perf/baseline.json]
// Prints a markdown table, appends it to perf-results/summary.md, and exits 0: the budgets in
// perf/budgets.ts are the gate, this is for seeing what a change did. Changes under 10% are noise.
import { appendFileSync, existsSync, readFileSync } from "node:fs";

const [current = "perf-results/metrics.json", baseline = "perf/baseline.json"] = process.argv.slice(2);
if (!existsSync(baseline)) {
  console.log(`No baseline at ${baseline}. Run \`pnpm perf:bench\` on main, then \`pnpm perf:baseline\`.`);
  process.exit(0);
}
const read = (f) => new Map(JSON.parse(readFileSync(f, "utf8")).map((r) => [`${r.project} · ${r.test}`, r.metrics]));
const now = read(current);
const before = read(baseline);
const higherIsBetter = new Set(["fps", "frames"]);
const ignore = new Set(["runs", "requests", "frames", "canvas", "canvases", "heapStartMB", "heapEndMB"]);

const rows = [];
for (const [key, m] of now) {
  const b = before.get(key);
  if (!b) continue;
  for (const [metric, value] of Object.entries(m)) {
    if (ignore.has(metric) || typeof value !== "number" || typeof b[metric] !== "number") continue;
    const old = b[metric];
    const diff = value - old;
    const rel = old === 0 ? (value === 0 ? 0 : Infinity) : diff / Math.abs(old);
    // Tiny absolute moves (a few ms, 0.001 CLS, 1 KB) are noise however large in percent.
    const floor = metric === "cls" ? 0.01 : /KB$/.test(metric) ? 5 : 20;
    if (Math.abs(rel) < 0.1 || Math.abs(diff) < floor) continue;
    const worse = higherIsBetter.has(metric) ? diff < 0 : diff > 0;
    rows.push(`| ${key} | ${metric} | ${old} | ${value} | ${worse ? "▲ worse" : "▼ better"} ${Number.isFinite(rel) ? `${Math.round(rel * 100)}%` : ""} |`);
  }
}
const md = rows.length
  ? `\n## Compared with baseline\n\n| test | metric | baseline | now | change |\n| --- | --- | --- | --- | --- |\n${rows.join("\n")}\n`
  : "\n## Compared with baseline\n\nNo metric moved more than 10%.\n";
console.log(md);
if (existsSync("perf-results")) appendFileSync("perf-results/summary.md", md);
