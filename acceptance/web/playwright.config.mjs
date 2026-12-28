// Web acceptance suite configuration. Run only by factory/web-verify.mjs inside the Playwright sandbox container.
import { defineConfig } from "@playwright/test";

const results = process.env.WEB_RESULTS ?? "/results";

export default defineConfig({
  testDir: ".",
  testMatch: /.*\.spec\.mjs$/,
  workers: 1,
  retries: 0,
  forbidOnly: true,
  fullyParallel: false,
  timeout: 30_000,
  globalSetup: "./global-setup.mjs",
  outputDir: `${results}/artifacts`,
  reporter: [["json", { outputFile: `${results}/report.json` }], ["line"]],
  use: { baseURL: "http://127.0.0.1:5180", screenshot: "only-on-failure", trace: "off", video: "off" },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
});
