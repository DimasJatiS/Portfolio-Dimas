import { mkdirSync, writeFileSync } from "node:fs";
import type { Reporter, TestCase, TestResult } from "@playwright/test/reporter";

/**
 * Collects every `metrics.json` attachment into one table: printed at the end of the run and written
 * to perf-results/summary.md (CI appends it to the job summary) and perf-results/metrics.json.
 */
export default class PerfSummary implements Reporter {
  private rows: { project: string; test: string; status: string; metrics: Record<string, unknown> }[] = [];

  onTestEnd(test: TestCase, result: TestResult) {
    // Keep only the final attempt of a retried test.
    const project = test.parent.project()?.name ?? "";
    this.rows = this.rows.filter((r) => !(r.project === project && r.test === test.title));
    const att = result.attachments.find((a) => a.name === "metrics.json" && a.body);
    if (!att?.body) return;
    this.rows.push({ project, test: test.title, status: result.status, metrics: JSON.parse(att.body.toString()) });
  }

  onEnd() {
    if (!this.rows.length) return;
    const skip = new Set(["profile", "worstFrames", "lcpElement"]);
    const keys = [...new Set(this.rows.flatMap((r) => Object.keys(r.metrics)))].filter((k) => !skip.has(k));
    const head = ["profile", "test", "ok", ...keys];
    const lines = [
      `| ${head.join(" | ")} |`,
      `| ${head.map(() => "---").join(" | ")} |`,
      ...this.rows.map((r) => `| ${[r.project, r.test, r.status === "passed" ? "✓" : "✗", ...keys.map((k) => fmt(r.metrics[k]))].join(" | ")} |`),
    ];
    const md = `## Performance\n\n${lines.join("\n")}\n`;
    mkdirSync("perf-results", { recursive: true });
    writeFileSync("perf-results/summary.md", md);
    writeFileSync("perf-results/metrics.json", JSON.stringify(this.rows, null, 2));
    console.log(`\n${md}`);
  }
}

function fmt(v: unknown) {
  if (v === undefined || v === null) return "";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}
