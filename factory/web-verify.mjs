// F6: web acceptance stage. The adapter runs in the hardened runtime container without network; the Playwright
// tests run in a second container that shares only the adapter's loopback. Candidate code never runs on the host.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import {
  METHOD, SANDBOX, TIMEOUTS, cleanup, runProcess, sandboxServeArgs, sandboxTesterArgs, tempDir, writeJson,
} from "./lib.mjs";

export const WEB_SUITE = "acceptance/web/suite.json";
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// The web suite declares its size and lists API-1..API-a followed by UI-1..UI-b, each once.
export function webSuiteProblem(suite) {
  if (suite?.method !== METHOD) return "web suite method is not acceptance-test";
  const n = suite.expectedCaseCount;
  if (!Number.isInteger(n) || n < 1) return "web suite does not declare expectedCaseCount";
  const ids = (suite.cases ?? []).map((c) => c?.id);
  if (ids.length !== n) return `web suite has ${ids.length} cases, expected ${n}`;
  const api = ids.filter((id) => /^API-/.test(id)).length;
  const want = [...Array.from({ length: api }, (_, i) => `API-${i + 1}`), ...Array.from({ length: n - api }, (_, i) => `UI-${i + 1}`)];
  const bad = ids.findIndex((id, i) => id !== want[i]);
  if (bad >= 0) return `web suite case ${bad + 1} is ${ids[bad]}, expected ${want[bad]}`;
  if (suite.cases.some((c) => !Array.isArray(c.requirements) || c.requirements.length === 0)) return "web suite case without requirements";
  return null;
}

// Flatten a Playwright JSON report into one entry per test.
export function reportTests(report) {
  const out = [];
  const walk = (suite) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests ?? []) out.push({ title: spec.title, file: spec.file, test });
    }
    for (const child of suite.suites ?? []) walk(child);
  };
  for (const s of report?.suites ?? []) walk(s);
  return out;
}

// Accept only if every declared case ran exactly once, with one result, and passed. Skipped, flaky, missing,
// duplicated or undeclared tests and global errors are failures.
export function evaluateReport(report, suite) {
  const problems = [];
  if (!report || typeof report !== "object") problems.push("no Playwright report");
  for (const e of report?.errors ?? []) problems.push(`runner error: ${String(e.message ?? e).slice(0, 500)}`);
  const byId = new Map();
  for (const t of reportTests(report)) {
    const id = /^((?:API|UI)-\d+)\b/.exec(t.title)?.[1];
    if (!id) { problems.push(`test without a case ID: ${t.title}`); continue; }
    if (!suite.cases.some((c) => c.id === id)) { problems.push(`undeclared test ${id}`); continue; }
    if (byId.has(id)) { problems.push(`${id} ran more than once`); continue; }
    byId.set(id, t);
  }
  const cases = suite.cases.map((c) => {
    const t = byId.get(c.id);
    let failure = null;
    if (!t) failure = "not executed";
    else {
      const results = t.test.results ?? [];
      const last = results.at(-1);
      if (t.test.status === "skipped" || last?.status === "skipped") failure = "skipped";
      else if (results.length !== 1) failure = `ran ${results.length} times (retries are not allowed)`;
      else if (t.test.status !== "expected" || last.status !== "passed") {
        failure = `${last?.status ?? t.test.status}: ${(last?.error?.message ?? last?.errors?.[0]?.message ?? "").replace(/\u001b\[[0-9;]*m/g, "").slice(0, 1500)}`;
      }
    }
    return { id: c.id, requirements: c.requirements, passed: !failure, failure, durationMs: t?.test.results?.[0]?.duration ?? null };
  });
  if (problems.length) for (const c of cases) if (c.passed) { c.passed = false; c.failure = `suite rejected: ${problems[0]}`; }
  return { cases, problems };
}

function files(dir) {
  const out = [];
  const walk = (d) => {
    if (!existsSync(d)) return;
    for (const name of readdirSync(d)) {
      const abs = join(d, name);
      const st = lstatSync(abs);
      if (st.isDirectory()) walk(abs);
      else if (st.isFile()) out.push(abs);
    }
  };
  walk(dir);
  return out;
}

// Keep only real PNG screenshots from the results directory.
export function collectScreenshots(resultsDir, dest) {
  const kept = [];
  for (const abs of files(join(resultsDir, "artifacts"))) {
    if (!abs.endsWith(".png")) continue;
    const head = readFileSync(abs).subarray(0, 8);
    if (!head.equals(PNG)) continue;
    const name = relative(join(resultsDir, "artifacts"), abs).split(sep).join("__").replace(/[^A-Za-z0-9_.-]/g, "_");
    mkdirSync(dest, { recursive: true });
    copyFileSync(abs, join(dest, name));
    kept.push(name);
  }
  return kept;
}

export function checkPlaywrightPackage(nodeModules) {
  const pkg = join(nodeModules, "@playwright/test/package.json");
  if (!existsSync(pkg)) throw new Error(`@playwright/test is not installed in ${nodeModules}; run npm ci`);
  const version = JSON.parse(readFileSync(pkg, "utf8")).version;
  if (version !== SANDBOX.playwrightVersion) throw new Error(`@playwright/test ${version} does not match the pinned image ${SANDBOX.playwrightVersion}`);
  return version;
}

// Fixture copies of the adapter for API-15 and API-16: [mode of acceptance/web/fixtures/symlinks.sh, port].
export const WEB_FIXTURES = [["nested", 5181], ["root", 5182]];
const defaultFixtureCommand = (port) => ["dotnet", "/fixture/app/ExpenseSplitter.Web.dll", "--port", String(port)];
const containerState = (name) => spawnSync("docker", ["inspect", "--format", "{{.State.Status}} exit code {{.State.ExitCode}}", name], { encoding: "utf8" }).stdout?.trim() || "unknown";
const containerLogs = (name) => { const l = spawnSync("docker", ["logs", name], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }); return `${l.stdout ?? ""}${l.stderr ?? ""}`; };

// Run the web suite against an adapter build. `suiteDir` is the pinned acceptance directory of the baseline.
// `fixtureCommand(port)` starts the adapter from the fixture copy at /fixture/app (default: the real adapter).
export async function runWebStage({ outDir, suiteDir, nodeModules, evidenceDir, command, fixtureCommand = defaultFixtureCommand, timeout = TIMEOUTS.web }) {
  const suite = JSON.parse(readFileSync(join(suiteDir, "web/suite.json"), "utf8"));
  const problem = webSuiteProblem(suite);
  if (problem) throw new Error(problem);
  checkPlaywrightPackage(nodeModules);
  const results = tempDir("web-results");
  const app = `expense-factory-app-${randomBytes(8).toString("hex")}`;
  const tester = `expense-factory-web-${randomBytes(8).toString("hex")}`;
  const started = Date.now();
  const fixtureScript = readFileSync(join(suiteDir, "web/fixtures/symlinks.sh"), "utf8");
  const fixtures = WEB_FIXTURES.map(([mode, port]) => ({ mode, port, name: `${app}-${mode}` }));
  try {
    const start = await runProcess("docker", sandboxServeArgs({ name: app, outDir, command }), { timeout: 60_000 });
    if (start.exitCode !== 0) throw new Error(`web app container did not start: ${start.stderr.trim().slice(0, 500)}`);
    for (const f of fixtures) {
      const args = sandboxServeArgs({ name: f.name, outDir, network: `container:${app}`, fixture: true, command: ["sh", "-c", fixtureScript, "fixture", f.mode, ...fixtureCommand(f.port)] });
      const r = await runProcess("docker", args, { timeout: 60_000 });
      f.startError = r.exitCode === 0 ? null : r.stderr.trim().slice(0, 500);
    }
    const run = await runProcess("docker", sandboxTesterArgs({ name: tester, app, nodeModules, suiteDir, resultsDir: results }), { timeout });
    if (run.timedOut) spawnSync("docker", ["rm", "--force", tester], { stdio: "ignore" });
    const state = containerState(app);
    const appOutput = containerLogs(app);
    mkdirSync(evidenceDir, { recursive: true });
    writeFileSync(join(evidenceDir, "web-app.log"), appOutput.slice(0, 64 * 1024));
    // A fixture copy that is not running fails only its own cases; its state is reported to the maker.
    const diagnostics = [];
    for (const f of fixtures) {
      f.state = f.startError ? `not started: ${f.startError}` : containerState(f.name);
      const out = f.startError ? "" : containerLogs(f.name);
      writeFileSync(join(evidenceDir, `web-app-${f.port}.log`), out.slice(0, 64 * 1024));
      if (!f.state.startsWith("running")) diagnostics.push(`adapter copy on port ${f.port} (${f.mode} symbolic-link fixture): ${f.state}; output: ${out.trim().slice(-1000) || "(none)"}`);
    }
    writeFileSync(join(evidenceDir, "web-tests.log"), `${run.stdout}${run.stderr}`.slice(0, 256 * 1024));
    let report = null;
    try { report = JSON.parse(readFileSync(join(results, "report.json"), "utf8")); } catch { /* evaluated below */ }
    const { cases, problems } = evaluateReport(report, suite);
    if (!report || !state.startsWith("running")) {
      problems.push(`web adapter container: ${state}; adapter output: ${appOutput.trim().slice(-1500) || "(none)"}; test runner: ${`${run.stdout}${run.stderr}`.trim().slice(-800)}`);
    }
    if (run.timedOut) for (const c of cases) if (c.passed) { c.passed = false; c.failure = "web stage timed out"; }
    const screenshots = collectScreenshots(results, join(evidenceDir, "web-screenshots"));
    const passed = cases.filter((c) => c.passed).length;
    const record = {
      method: METHOD,
      verdict: problems.length === 0 && !run.timedOut && cases.length === suite.expectedCaseCount && passed === cases.length ? "ACCEPTED" : "REJECTED",
      expected: suite.expectedCaseCount, executed: cases.filter((c) => c.failure !== "not executed").length, passed, failed: cases.length - passed,
      problems, diagnostics, fixtures: fixtures.map((f) => ({ mode: f.mode, port: f.port, state: f.state })), timedOut: run.timedOut, exitCode: run.exitCode, durationMs: Date.now() - started,
      appCommand: sandboxServeArgs({ name: "<app>", outDir: "<build-output>", command }).join(" "),
      fixtureCommand: sandboxServeArgs({ name: "<app>-<mode>", outDir: "<build-output>", network: "container:expense-factory-app", fixture: true, command: ["sh", "-c", "<acceptance/web/fixtures/symlinks.sh>", "fixture", "<mode>", ...fixtureCommand("<port>")] }).join(" "),
      testCommand: sandboxTesterArgs({ name: "<tester>", app: "<app>", nodeModules: "<node_modules>", suiteDir: "<baseline acceptance>", resultsDir: "<results>" }).join(" "),
      screenshots, cases,
    };
    writeJson(join(evidenceDir, "web-acceptance.json"), record);
    return record;
  } finally {
    for (const f of fixtures) spawnSync("docker", ["rm", "--force", f.name], { stdio: "ignore" });
    spawnSync("docker", ["rm", "--force", app], { stdio: "ignore" });
    cleanup(results);
  }
}
