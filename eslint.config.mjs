import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  ...nextVitals,
  ...nextTs,
  { ignores: [".next/**", "studio/**", "node_modules/**", "playwright-report/**", "test-results/**", "perf-report/**", "perf-results/**", ".lighthouse/**", "next-env.d.ts"] },
];

export default config;
