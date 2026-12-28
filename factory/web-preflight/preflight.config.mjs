// F7 preflight of the web test sandbox. Run by factory/preflight.mjs only.
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: /.*\.spec\.mjs$/,
  workers: 1,
  retries: 0,
  forbidOnly: true,
  timeout: 60_000,
  outputDir: "/results/artifacts",
  reporter: [["json", { outputFile: "/results/report.json" }], ["line"]],
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
});
