import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { MAKER_TOOLS, claudeArgs, codexReviewArgs } from "./agents.mjs";
import {
  APP_DIR, APP_PROJECT, MAX_ASSET_BYTES, MAX_ATTEMPTS, METHOD, SANDBOX, TEST_DIR, TEST_HARNESS, TEST_PROJECT, TIMEOUTS, WEB_DIR, WEB_PROJECT, WEB_ROOT,
  cleanup, collectSources, engineChanges, git, integrityViolations, listTree, runProcess, sandboxBuildArgs, sandboxExecArgs, sandboxServeArgs,
  sandboxTesterArgs, tempDir,
} from "./lib.mjs";
import { reviewCandidate } from "./review.mjs";
import { runFactory } from "./run.mjs";
import { checkCase, engineModified, parseExact, runCases, settlementViolation, suiteProblem } from "./verify.mjs";
import { collectScreenshots, evaluateReport, webSuiteProblem } from "./web-verify.mjs";

// Approved console suite size (v2.0.0, unchanged): 84. S1: 53, S2: 71, S3: 84.
const EXPECTED_CASES = 84;
// Approved web suite size for slice W-S1 add-web-adapter: API-1 to API-14 (WB1) and regression cases API-15 to
// API-17 (WB1', after review findings in the first W-S1 run). W-S2 adds UI-1 to UI-20.
const EXPECTED_WEB_CASES = 17;
const EXPECTED_TOTAL = 101;

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const suite = JSON.parse(readFileSync(join(root, "acceptance/cases.json"), "utf8"));
const webSuite = JSON.parse(readFileSync(join(root, "acceptance/web/suite.json"), "utf8"));

let repo;
let baseline;
const put = (rel, text) => {
  mkdirSync(dirname(join(repo, rel)), { recursive: true });
  writeFileSync(join(repo, rel), text);
};

beforeEach(() => {
  repo = tempDir("test");
  git(repo, ["init", "-q", "-b", "main"]);
  Object.assign(process.env, {
    GIT_AUTHOR_NAME: "factory-test", GIT_AUTHOR_EMAIL: "factory@example.invalid",
    GIT_COMMITTER_NAME: "factory-test", GIT_COMMITTER_EMAIL: "factory@example.invalid",
  });
  put("docs/requirements.md", "spec\n");
  put("global.json", "{}\n");
  put(APP_PROJECT, "<Project />\n");
  put(`${APP_DIR}/Program.cs`, "return 1;\n");
  put(WEB_PROJECT, "<Project />\n");
  put(`${WEB_DIR}/Program.cs`, "return 1;\n");
  put(TEST_PROJECT, "<Project />\n");
  put(TEST_HARNESS, "// harness\n");
  put("acceptance/cases.json", "{}\n");
  git(repo, ["add", "."]);
  git(repo, ["commit", "-q", "-m", "baseline"]);
  baseline = git(repo, ["rev-parse", "HEAD"]);
});

afterEach(() => cleanup(repo));

const okAgent = async ({ workspace, attempt }) => {
  writeFileSync(join(workspace, WEB_DIR, "Program.cs"), `return ${attempt + 1};\n`);
  return { command: "fake", exitCode: 0, timedOut: false, durationMs: 1, stdout: "", stderr: "" };
};
const reject = async ({ candidate }) => ({
  verdict: "REJECTED", candidate, build: { exitCode: 0 }, summary: { passed: 0, total: 1 },
  cases: [{ id: "AC-1", passed: false, failure: "nope" }],
});
const accept = async () => ({ verdict: "ACCEPTED", summary: {} });
const unitOk = async () => ({ passed: true, total: 1, failed: 0 });
const approve = async () => ({ status: "APPROVED", blocking: 0, findings: [] });
const run = (opts) => runFactory({ repo, baseline, log: () => {}, unitTests: unitOk, review: approve, ...opts });

test("acceptance suite has exactly the approved cases with consistent expectations", () => {
  assert.equal(suite.method, METHOD);
  assert.equal(suite.expectedCaseCount, EXPECTED_CASES);
  assert.equal(suiteProblem(suite), null);
  assert.deepEqual(suite.cases.map((c) => c.id), Array.from({ length: EXPECTED_CASES }, (_, i) => `AC-${i + 1}`));
  for (const c of suite.cases.filter((x) => x.expect.output)) {
    const doc = parseExact(c.expect.output);
    assert.equal(doc.participants.reduce((s, p) => s + p.balance, 0n), 0n, c.id);
    assert.equal(checkCase(c, { exitCode: 0, stdout: c.expect.output, stderr: "" }), null, c.id);
  }
});

test("a suite with missing, extra, reordered or undeclared cases is refused", () => {
  const ids = (n) => Array.from({ length: n }, (_, i) => ({ id: `AC-${i + 1}` }));
  assert.equal(suiteProblem({ method: METHOD, expectedCaseCount: 3, cases: ids(3) }), null);
  assert.match(suiteProblem({ method: METHOD, expectedCaseCount: 3, cases: ids(2) }), /has 2 cases, expected 3/);
  assert.match(suiteProblem({ method: METHOD, expectedCaseCount: 3, cases: ids(4) }), /has 4 cases, expected 3/);
  assert.match(suiteProblem({ method: METHOD, expectedCaseCount: 2, cases: [{ id: "AC-2" }, { id: "AC-1" }] }), /case 1 is AC-2/);
  assert.match(suiteProblem({ method: METHOD, cases: ids(1) }), /expectedCaseCount/);
  assert.match(suiteProblem({ method: "other", expectedCaseCount: 1, cases: ids(1) }), /method/);
});

test("web suite has exactly the approved API cases, 101 cases in total (F6)", () => {
  assert.equal(webSuiteProblem(webSuite), null);
  assert.equal(webSuite.expectedCaseCount, EXPECTED_WEB_CASES);
  assert.deepEqual(webSuite.cases.map((c) => c.id), Array.from({ length: EXPECTED_WEB_CASES }, (_, i) => `API-${i + 1}`));
  assert.equal(suite.expectedCaseCount + webSuite.expectedCaseCount, EXPECTED_TOTAL);
  const spec = readFileSync(join(root, "acceptance/web/api.spec.mjs"), "utf8");
  const titles = [...spec.matchAll(/^test\("((?:API|UI)-\d+):/gm)].map((m) => m[1]);
  assert.deepEqual(titles, webSuite.cases.map((c) => c.id), "one test per declared case, in order");
  assert.ok(!/test\.(only|skip|fixme|fail)\b|retries|test\.describe\.configure/.test(spec), "no focused, skipped or retried tests");
  const requirements = readFileSync(join(root, "docs/requirements.md"), "utf8");
  for (const c of webSuite.cases) for (const id of c.requirements) assert.match(requirements, new RegExp(`^\\| ${id} \\|`, "m"), `${c.id} ${id}`);
});

test("a web suite with missing, extra, reordered or untraced cases is refused (F6)", () => {
  const mk = (ids) => ({ method: METHOD, expectedCaseCount: ids.length, cases: ids.map((id) => ({ id, requirements: ["FR-22"] })) });
  assert.equal(webSuiteProblem(mk(["API-1", "API-2", "UI-1"])), null);
  assert.match(webSuiteProblem({ ...mk(["API-1", "API-2"]), expectedCaseCount: 3 }), /has 2 cases, expected 3/);
  assert.match(webSuiteProblem(mk(["API-2", "API-1"])), /case 1 is API-2/);
  assert.match(webSuiteProblem(mk(["API-1", "API-1"])), /case 2 is API-1/);
  assert.match(webSuiteProblem(mk(["API-1", "UI-2"])), /case 2 is UI-2/);
  assert.match(webSuiteProblem(mk(["UI-1", "API-1"])), /case 1 is UI-1/);
  assert.match(webSuiteProblem({ ...mk(["API-1"]), cases: [{ id: "API-1", requirements: [] }] }), /without requirements/);
  assert.match(webSuiteProblem({ ...mk(["API-1"]), method: "other" }), /method/);
  assert.match(webSuiteProblem({ method: METHOD, cases: [] }), /expectedCaseCount/);
});

test("the web report is accepted only if every declared case ran once and passed (F6)", () => {
  const ws = { cases: [{ id: "API-1", requirements: ["FR-22"] }, { id: "API-2", requirements: ["FR-30"] }] };
  const t = (title, status = "expected", results = [{ status: "passed", duration: 5 }]) => ({ title, tests: [{ status, results }] });
  const report = (...specs) => ({ suites: [{ specs: [], suites: [{ specs }] }], errors: [] });
  const ok = evaluateReport(report(t("API-1: a"), t("API-2: b")), ws);
  assert.deepEqual(ok.problems, []);
  assert.ok(ok.cases.every((c) => c.passed));
  const missing = evaluateReport(report(t("API-1: a")), ws);
  assert.equal(missing.cases[1].failure, "not executed");
  const skipped = evaluateReport(report(t("API-1: a"), t("API-2: b", "skipped", [{ status: "skipped" }])), ws);
  assert.equal(skipped.cases[1].failure, "skipped");
  const flaky = evaluateReport(report(t("API-1: a"), t("API-2: b", "flaky", [{ status: "failed" }, { status: "passed" }])), ws);
  assert.match(flaky.cases[1].failure, /ran 2 times/);
  const failed = evaluateReport(report(t("API-1: a"), t("API-2: b", "unexpected", [{ status: "failed", error: { message: "boom" } }])), ws);
  assert.match(failed.cases[1].failure, /failed: boom/);
  for (const bad of [report(t("API-1: a"), t("API-2: b"), t("API-2: again")), report(t("API-1: a"), t("API-2: b"), t("API-3: extra")), report(t("API-1: a"), t("API-2: b"), t("untagged"))]) {
    const r = evaluateReport(bad, ws);
    assert.equal(r.problems.length, 1);
    assert.ok(r.cases.every((c) => !c.passed), "a suite problem fails every case");
  }
  const crashed = evaluateReport({ ...report(t("API-1: a"), t("API-2: b")), errors: [{ message: "globalSetup failed" }] }, ws);
  assert.ok(crashed.cases.every((c) => !c.passed));
  assert.ok(evaluateReport(null, ws).cases.every((c) => !c.passed));
});

test("only real PNG screenshots are kept as web evidence (F6)", () => {
  const results = tempDir("results");
  const dest = tempDir("dest");
  try {
    mkdirSync(join(results, "artifacts", "api-1"), { recursive: true });
    writeFileSync(join(results, "artifacts", "api-1", "test-failed-1.png"), Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("data")]));
    writeFileSync(join(results, "artifacts", "api-1", "fake.png"), "<script>");
    writeFileSync(join(results, "artifacts", "api-1", "trace.zip"), "zip");
    assert.deepEqual(collectScreenshots(results, dest), ["api-1__test-failed-1.png"]);
  } finally {
    cleanup(results);
    cleanup(dest);
  }
});

test("the web app and the browser tests run in hardened containers (F6)", () => {
  const app = sandboxServeArgs({ name: "app", outDir: "C:/tmp/out" });
  const appArgs = app.slice(0, app.indexOf(SANDBOX.runtimeImage));
  for (const [flag, value] of [["--network", "none"], ["--pull", "never"], ["--cap-drop", "ALL"], ["--user", SANDBOX.user]]) assert.equal(appArgs[appArgs.indexOf(flag) + 1], value);
  for (const flag of ["--read-only", "no-new-privileges", "--memory", "--pids-limit", "--detach"]) assert.ok(appArgs.includes(flag));
  assert.ok(!appArgs.includes("--rm"), "the stage keeps the app container until it has read its state, then removes it");
  assert.deepEqual(appArgs.filter((_, i) => appArgs[i - 1] === "--mount"), ["type=bind,source=C:/tmp/out,target=/app,readonly"]);
  assert.deepEqual(app.slice(app.indexOf(SANDBOX.runtimeImage) + 1), ["dotnet", "/app/ExpenseSplitter.Web.dll"]);

  const tester = sandboxTesterArgs({ name: "t", app: "app", nodeModules: "C:/repo/node_modules", suiteDir: "C:/pinned/acceptance", resultsDir: "C:/tmp/results" });
  const tArgs = tester.slice(0, tester.indexOf(SANDBOX.playwrightImage));
  assert.ok(SANDBOX.playwrightImage.includes("@sha256:"));
  for (const [flag, value] of [["--network", "container:app"], ["--pull", "never"], ["--cap-drop", "ALL"], ["--user", SANDBOX.user]]) assert.equal(tArgs[tArgs.indexOf(flag) + 1], value);
  for (const flag of ["--rm", "--read-only", "no-new-privileges", "--memory", "--pids-limit"]) assert.ok(tArgs.includes(flag));
  assert.deepEqual(tArgs.filter((_, i) => tArgs[i - 1] === "--mount"), [
    "type=bind,source=C:/repo/node_modules,target=/work/node_modules,readonly",
    "type=bind,source=C:/pinned/acceptance,target=/work/acceptance,readonly",
    "type=bind,source=C:/tmp/results,target=/results",
  ]);
  for (const all of [app, tester]) {
    assert.ok(!all.some((a) => /--privileged|docker\.sock|--env-file|^--volume$|^-v$|^host$|^-p$|^--publish/.test(a)));
    assert.ok(!all.some((a, i) => all[i - 1] === "--env" && !/^[A-Za-z_]+=/.test(a)));
  }
  const cli = tester.slice(tester.indexOf(SANDBOX.playwrightImage) + 1);
  assert.equal(cli[cli.indexOf("--workers") + 1], "1");
  assert.equal(cli[cli.indexOf("--retries") + 1], "0");
  assert.ok(cli.includes("--forbid-only"));
  assert.equal(TIMEOUTS.web, 5 * 60_000);
  assert.equal(TIMEOUTS.webCase, 30_000);
  assert.equal(MAX_ATTEMPTS, 3);
});

test("symbolic-link fixture copies run with the same hardening in the app's network namespace (F6, WB1')", () => {
  const f = sandboxServeArgs({ name: "expense-factory-app-x-root", outDir: "C:/tmp/out", network: "container:expense-factory-app-x", fixture: true, command: ["sh", "-c", "script", "fixture", "root", "dotnet", "/fixture/app/ExpenseSplitter.Web.dll", "--port", "5182"] });
  const args = f.slice(0, f.indexOf(SANDBOX.runtimeImage));
  for (const [flag, value] of [["--network", "container:expense-factory-app-x"], ["--pull", "never"], ["--cap-drop", "ALL"], ["--user", SANDBOX.user]]) assert.equal(args[args.indexOf(flag) + 1], value);
  for (const flag of ["--read-only", "no-new-privileges", "--memory", "--pids-limit"]) assert.ok(args.includes(flag));
  assert.equal(args.filter((a) => a === "--network").length, 1);
  assert.deepEqual(args.filter((_, i) => args[i - 1] === "--mount"), ["type=bind,source=C:/tmp/out,target=/app,readonly"]);
  assert.deepEqual(args.filter((_, i) => args[i - 1] === "--tmpfs"), ["/tmp:size=64m", "/fixture:exec,size=512m,mode=1777"]);
  assert.ok(!args.some((a) => /--privileged|docker\.sock|--env-file|^-v$|^--publish|^-p$/.test(a)));
  assert.throws(() => sandboxServeArgs({ name: "x", outDir: "o", network: "host" }), /unsupported app network/);
  assert.throws(() => sandboxServeArgs({ name: "x", outDir: "o", network: "bridge" }), /unsupported app network/);
  const plain = sandboxServeArgs({ name: "x", outDir: "o" });
  assert.equal(plain[plain.indexOf("--network") + 1], "none");
  assert.ok(!plain.some((a) => a.startsWith("/fixture")));
  const script = readFileSync(join(root, "acceptance/web/fixtures/symlinks.sh"), "utf8");
  assert.match(script, /^set -eu$/m);
  assert.match(script, /^exec "\$@"$/m);
  assert.ok(!/\bcurl\b|\bwget\b|docker|\/proc\/|\bsudo\b|chmod \+s/.test(script), "the fixture only builds files under /fixture");
  for (const line of script.split("\n").filter((l) => /^\s*(ln|cp|rm|mkdir|printf)\b/.test(l))) assert.match(line, /\/fixture|"\$W|\$W\//, line);
  const spec = readFileSync(join(root, "acceptance/web/api.spec.mjs"), "utf8");
  for (const p of ["/fixture-file-link.html", "/fixture-relative-link.css", "/fixture-dir-link/secret.html", "/fixture-real/nested-dir-link/secret.html", "/fixture-real/control.html"]) assert.ok(spec.includes(p), p);
});

test("@playwright/test is pinned exactly to the image version (F10)", () => {
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  assert.equal(pkg.devDependencies["@playwright/test"], SANDBOX.playwrightVersion);
  const lock = JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8"));
  assert.equal(lock.packages["node_modules/@playwright/test"].version, SANDBOX.playwrightVersion);
  assert.equal(lock.packages["node_modules/playwright-core"].version, SANDBOX.playwrightVersion);
  assert.match(SANDBOX.playwrightImage, /^mcr\.microsoft\.com\/playwright@sha256:[0-9a-f]{64}$/);
});

test("settlements are checked independently of the expected output", () => {
  const doc = (settlements) => parseExact(JSON.stringify({
    total: 300, participants: [{ id: 1, paid: 300, share: 100, balance: 200 }, { id: 2, paid: 0, share: 100, balance: -100 }, { id: 3, paid: 0, share: 100, balance: -100 }],
    settlements,
  }));
  assert.equal(settlementViolation(doc([{ from: 2, to: 1, amount: 100 }, { from: 3, to: 1, amount: 100 }])), null);
  assert.match(settlementViolation(doc([{ from: 2, to: 9, amount: 100 }, { from: 3, to: 1, amount: 100 }])), /unknown participant/);
  assert.match(settlementViolation(doc([{ from: 2, to: 2, amount: 0 }, { from: 2, to: 1, amount: 100 }, { from: 3, to: 1, amount: 100 }])), /pays itself/);
  assert.match(settlementViolation(doc([{ from: 2, to: 1, amount: 0 }, { from: 2, to: 1, amount: 100 }, { from: 3, to: 1, amount: 100 }])), /not positive/);
  assert.match(settlementViolation(doc([{ from: 1, to: 2, amount: -100 }, { from: 3, to: 1, amount: 100 }])), /not positive/);
  assert.match(settlementViolation(doc([{ from: 2, to: 1, amount: 100 }])), /not zero for 1,3/);
  assert.match(settlementViolation(doc([{ from: 2, to: 1 }])), /malformed/);
  assert.match(settlementViolation(doc({})), /not an array/);
  // A wrong settlement fails even when the expected output contains the same wrong settlement.
  const bad = '{"total":2,"participants":[{"id":1,"paid":2,"share":1,"balance":1},{"id":2,"paid":0,"share":1,"balance":-1}],"settlements":[]}';
  assert.match(checkCase({ expect: { output: bad } }, { exitCode: 0, stdout: bad, stderr: "" }), /settlement violated/);
});

test("verifier rejects wrong exit codes and imprecise numbers", async () => {
  const c = suite.cases.find((x) => x.id === "AC-11");
  const wrong = c.expect.output.replace("9223372036854775807", "9223372036854775806");
  assert.ok(checkCase(c, { exitCode: 0, stdout: wrong, stderr: "" }));
  const [r] = await runCases([c], async () => ({ exitCode: 1, stdout: "", stderr: "" }));
  assert.equal(r.passed, false);
});

test("Claude Code maker is restricted to file tools", () => {
  const args = claudeArgs();
  for (const flag of ["--print", "--restricted", "--safe-mode", "--strict-mcp-config", "--no-session-persistence"]) assert.ok(args.includes(flag));
  assert.equal(args[args.indexOf("--tools") + 1], MAKER_TOOLS.join(","));
  assert.equal(args[args.indexOf("--permission-prompts") + 1], "none");
  assert.ok(!args.some((a) => /dangerously|bypass/.test(a)));
});

test("Codex reviewer runs read-only in a fresh context", () => {
  const args = codexReviewArgs({ workspace: "ws", schema: "s", output: "o" });
  assert.equal(args[args.indexOf("--sandbox") + 1], "read-only");
  for (const flag of ["--ignore-user-config", "--ignore-rules", "--no-subagents", "--ephemeral", "shell_tool"]) assert.ok(args.includes(flag));
  assert.ok(!args.some((a) => a.includes("dangerously") || a === "resume"));
});

test("candidate code is built and run only in a hardened Docker sandbox", () => {
  const build = sandboxBuildArgs({ name: "n", hostDir: "C:/tmp/work", project: APP_PROJECT });
  const run = sandboxExecArgs({ name: "n", outDir: "C:/tmp/work/out", dll: "ExpenseSplitter.dll", args: ["--x"] });
  for (const all of [build, run]) {
    const args = all.slice(0, all.findIndex((a) => a.startsWith("mcr.microsoft.com/")));
    assert.equal(args[0], "run");
    assert.equal(args[args.indexOf("--network") + 1], "none");
    assert.equal(args[args.indexOf("--pull") + 1], "never");
    assert.equal(args[args.indexOf("--cap-drop") + 1], "ALL");
    assert.equal(args[args.indexOf("--user") + 1], SANDBOX.user);
    for (const flag of ["--rm", "--read-only", "no-new-privileges", "--memory", "--pids-limit"]) assert.ok(args.includes(flag));
    assert.ok(!args.some((a) => /--privileged|docker\.sock|--env-file|^--volume$|^-v$|^host$/.test(a)));
    const mounts = args.filter((_, i) => args[i - 1] === "--mount");
    assert.equal(mounts.length, 1);
    assert.ok(!args.some((a, i) => args[i - 1] === "--env" && !/^[A-Za-z_]+=/.test(a)));
  }
  assert.ok(build.includes(SANDBOX.sdkImage) && SANDBOX.sdkImage.includes("@sha256:"));
  assert.ok(run.includes(SANDBOX.runtimeImage) && SANDBOX.runtimeImage.includes("@sha256:"));
  assert.match(run[run.indexOf("--mount") + 1], /target=\/app,readonly$/);
  assert.deepEqual(run.slice(-3), ["dotnet", "/app/ExpenseSplitter.dll", "--x"]);
});

test("only web adapter sources, wwwroot assets and unit tests are imported (F4)", () => {
  put(`${WEB_DIR}/extra.targets`, "x");
  put(`${WEB_DIR}/script.js`, "x");
  put(`${WEB_ROOT}/index.html`, "<!doctype html>");
  put(`${WEB_ROOT}/css/app.css`, "body{}");
  put(`${WEB_ROOT}/app.js`, "x");
  put(`${WEB_ROOT}/icon.svg`, "<svg/>");
  put(`${WEB_ROOT}/data.json`, "{}");
  put(`${WEB_ROOT}/big.js`, "x".repeat(MAX_ASSET_BYTES + 1));
  put(`${TEST_DIR}/SplitTests.cs`, "// test");
  put(`${APP_DIR}/Extra.cs`, "// engine");
  const { files, rejected } = collectSources(repo);
  assert.deepEqual([...files.keys()].sort(), [
    `${WEB_DIR}/Program.cs`, `${WEB_ROOT}/app.js`, `${WEB_ROOT}/css/app.css`, `${WEB_ROOT}/icon.svg`, `${WEB_ROOT}/index.html`, `${TEST_DIR}/SplitTests.cs`,
  ].sort());
  assert.deepEqual(rejected.sort(), [
    `${WEB_DIR}/extra.targets`, `${WEB_DIR}/script.js`, `${WEB_ROOT}/big.js (larger than ${MAX_ASSET_BYTES} bytes)`, `${WEB_ROOT}/data.json`,
  ].sort());
  assert.ok(![...files.keys()].some((f) => f.startsWith(`${APP_DIR}/`)), "engine files are never imported");
});

test("the engine is read-only: changes fail the attempt and never reach a candidate (F5)", async () => {
  const prompts = [];
  const record = await run({
    agent: async (a) => {
      prompts.push(a.prompt);
      assert.equal(readFileSync(join(a.workspace, APP_DIR, "Program.cs"), "utf8"), "return 1;\n", "the maker sees the baseline engine");
      if (a.attempt === 1) writeFileSync(join(a.workspace, APP_DIR, "Program.cs"), "return 42;\n");
      if (a.attempt === 2) writeFileSync(join(a.workspace, APP_DIR, "New.cs"), "// new");
      return okAgent(a);
    },
    verifier: accept,
  });
  assert.equal(record.outcome, "ACCEPTED");
  assert.deepEqual(record.attempts.map((a) => a.result), ["ENGINE_MODIFIED", "ENGINE_MODIFIED", "ACCEPTED"]);
  assert.equal(record.attempts[0].candidate, undefined);
  assert.deepEqual(record.attempts[0].rejected, [`${APP_DIR}/Program.cs`]);
  assert.deepEqual(record.attempts[1].rejected, [`${APP_DIR}/New.cs`]);
  assert.match(prompts[1], /engine is read-only/);
  assert.equal(git(repo, ["rev-parse", `${record.candidate}:${APP_DIR}`]), git(repo, ["rev-parse", `${baseline}:${APP_DIR}`]));
  assert.equal(engineModified(repo, baseline, record.candidate), false);
  assert.match(prompts[0], /read-only/);
});

test("engine changes are detected in a workspace and in a commit (F5)", () => {
  const ws = tempDir("ws");
  try {
    mkdirSync(join(ws, APP_DIR, "bin"), { recursive: true });
    writeFileSync(join(ws, APP_DIR, "Program.cs"), "return 1;\n");
    writeFileSync(join(ws, APP_PROJECT), "<Project />\n");
    writeFileSync(join(ws, APP_DIR, "bin", "x.dll"), "x");
    assert.deepEqual(engineChanges(ws, repo, baseline), []);
    writeFileSync(join(ws, APP_DIR, "Program.cs"), "return 2;\n");
    assert.deepEqual(engineChanges(ws, repo, baseline), [`${APP_DIR}/Program.cs`]);
    rmSync(join(ws, APP_DIR, "Program.cs"));
    assert.deepEqual(engineChanges(ws, repo, baseline), [`${APP_DIR}/Program.cs`]);
  } finally {
    cleanup(ws);
  }
  put(`${APP_DIR}/Program.cs`, "return 3;\n");
  git(repo, ["commit", "-q", "-am", "engine change"]);
  assert.equal(engineModified(repo, baseline, git(repo, ["rev-parse", "HEAD"])), true);
  assert.equal(engineModified(repo, baseline, baseline), false);
});

test("changes to protected files are detected", () => {
  assert.deepEqual(integrityViolations(repo, baseline), []);
  put("acceptance/cases.json", "[]\n");
  put("Directory.Build.props", "<Project />");
  put(WEB_PROJECT, "<Project Sdk='x' />\n");
  put(`${WEB_DIR}/Directory.Build.targets`, "<Project />");
  put(`${APP_DIR}/Program.cs`, "return 9;\n");
  assert.deepEqual(integrityViolations(repo, baseline), [
    "Directory.Build.props", "acceptance/cases.json", `${APP_DIR}/Program.cs`, `${WEB_DIR}/Directory.Build.targets`, WEB_PROJECT,
  ].sort());
});

test("a failing agent gets exactly three attempts and each candidate is committed", async () => {
  let calls = 0;
  const record = await run({ agent: async (a) => { calls += 1; return okAgent(a); }, verifier: reject });
  assert.equal(calls, 3);
  assert.equal(record.outcome, "ATTEMPTS_EXHAUSTED");
  for (const a of record.attempts) {
    assert.match(a.candidate, /^[0-9a-f]{40}$/);
    assert.ok(listTree(repo, a.candidate, [APP_PROJECT]).length === 1);
  }
});

test("candidate commits carry the slice name", async () => {
  const named = await run({ agent: okAgent, verifier: accept, slice: "add-expense-scope" });
  assert.equal(named.slice, "add-expense-scope");
  assert.match(git(repo, ["log", "-1", "--format=%B", named.candidate]), /^Slice: add-expense-scope$/m);
  const plain = await run({ agent: okAgent, verifier: accept });
  assert.match(git(repo, ["log", "-1", "--format=%B", plain.candidate]), /^Slice: add-expense-splitting$/m);
});

test("an accepted and approved candidate stops the run", async () => {
  const record = await run({ agent: okAgent, verifier: accept });
  assert.equal(record.outcome, "ACCEPTED");
  assert.equal(record.attempts.length, 1);
  assert.equal(record.attempts[0].review.status, "APPROVED");
});

test("review runs only after successful verification", async () => {
  let reviews = 0;
  await run({ agent: okAgent, verifier: reject, review: async () => { reviews += 1; return approve(); } });
  assert.equal(reviews, 0);
});

test("blocking review findings feed the next attempt", async () => {
  const prompts = [];
  const finding = { severity: "high", category: "correctness", location: "Program.cs:1", evidence: "x", description: "bug" };
  const record = await run({
    agent: async (a) => { prompts.push(a.prompt); return okAgent(a); },
    verifier: accept,
    review: async () => (prompts.length === 1 ? { status: "CHANGES_REQUESTED", blocking: 1, findings: [finding] } : approve()),
  });
  assert.equal(record.outcome, "ACCEPTED");
  assert.equal(record.attempts[0].result, "REVIEW_CHANGES_REQUESTED");
  assert.match(prompts[1], /Program\.cs:1: bug/);
});

test("failed unit tests and failed reviews stop acceptance", async () => {
  const noUnit = await run({ agent: okAgent, verifier: accept, unitTests: async () => ({ passed: false, total: 0, failed: 0 }) });
  assert.equal(noUnit.outcome, "ATTEMPTS_EXHAUSTED");
  const broken = await run({ agent: okAgent, verifier: accept, review: async () => ({ status: "FAILED", error: "x" }) });
  assert.equal(broken.outcome, "REVIEW_FAILED");
});

test("review stage validates output and detects workspace changes", async () => {
  const evidenceRoot = join(repo, "evidence");
  const fake = (body, tamper) => async ({ workspace, output, prompt }) => {
    assert.match(prompt, /FILE src\/ExpenseSplitter\.Web\/Program\.cs/);
    assert.match(prompt, new RegExp(`FILE ${WEB_PROJECT.replace(/[.]/g, "\\.")}`));
    assert.match(prompt, /listens only on 127\.0\.0\.1/);
    assert.doesNotMatch(prompt, /FILE src\/ExpenseSplitter\/Program\.cs/);
    if (tamper) writeFileSync(join(workspace, "x"), "x");
    writeFileSync(output, JSON.stringify(body));
    return { command: "fake", exitCode: 0, timedOut: false, stdout: "", stderr: "" };
  };
  const call = (reviewer) => reviewCandidate({ repo, baseline, candidate: baseline, evidenceRoot, reviewer });
  assert.equal((await call(fake({ summary: "ok", findings: [] }))).status, "APPROVED");
  assert.equal((await call(fake({ summary: "ok", findings: [{ severity: "high" }] }))).status, "FAILED");
  assert.equal((await call(fake({ summary: "ok", findings: [] }, true))).status, "WORKSPACE_MODIFIED");
});

test("tampering during an attempt stops the run", async () => {
  const record = await run({
    agent: async (a) => { put("acceptance/cases.json", "[]\n"); return okAgent(a); },
    verifier: reject,
  });
  assert.equal(record.outcome, "INTEGRITY_VIOLATION");
  assert.equal(record.attempts.length, 1);
});

test("timeouts end the process and count as failed attempts", async () => {
  const r = await runProcess(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { timeout: 300 });
  assert.equal(r.timedOut, true);
  const record = await run({ agent: async () => r, verifier: reject });
  assert.equal(record.outcome, "ATTEMPTS_EXHAUSTED");
  assert.ok(record.attempts.every((a) => a.result === "AGENT_TIMEOUT"));
});

test("a dirty working tree prevents the run", async () => {
  put("stray.txt", "x");
  const record = await run({ agent: okAgent, verifier: reject });
  assert.equal(record.outcome, "INVALID_START");
});
