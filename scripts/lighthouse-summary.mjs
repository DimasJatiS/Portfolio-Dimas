// Prints the median Lighthouse run of every URL as a markdown table (CI appends it to the job summary).
//   node scripts/lighthouse-summary.mjs [.lighthouse]
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2] ?? ".lighthouse";
const ms = (a) => Math.round(a.numericValue);
let out = "";
for (const preset of ["mobile", "desktop"]) {
  const manifest = join(root, preset, "manifest.json");
  if (!existsSync(manifest)) continue;
  const rows = JSON.parse(readFileSync(manifest, "utf8"))
    .filter((r) => r.isRepresentativeRun)
    .map((r) => {
      const { audits: a, environment } = JSON.parse(readFileSync(r.jsonPath, "utf8"));
      const s = r.summary;
      const pct = (k) => (s[k] === undefined ? "" : Math.round(s[k] * 100));
      return `| ${new URL(r.url).pathname} | ${pct("performance")} | ${pct("accessibility")} | ${pct("best-practices")} | ${pct("seo")} | ${ms(a["first-contentful-paint"])} | ${ms(a["largest-contentful-paint"])} | ${ms(a["total-blocking-time"])} | ${a["cumulative-layout-shift"].numericValue.toFixed(3)} | ${ms(a["speed-index"])} | ${Math.round(environment.benchmarkIndex)} |`;
    });
  out += `\n## Lighthouse (${preset}, median of runs)\n\n| page | perf | a11y | best practices | SEO | FCP ms | LCP ms | TBT ms | CLS | Speed Index | machine benchmarkIndex |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n${rows.join("\n")}\n`;
}
console.log(out || `No Lighthouse results under ${root}.`);
