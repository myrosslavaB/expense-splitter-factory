import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { MAKER_TOOLS, claudeArgs, codexReviewArgs } from "./agents.mjs";
import { APP_DIR, APP_PROJECT, METHOD, SANDBOX, TEST_DIR, TEST_HARNESS, TEST_PROJECT, cleanup, sandboxBuildArgs, sandboxExecArgs, collectSources, git, integrityViolations, listTree, runProcess, tempDir } from "./lib.mjs";
import { reviewCandidate } from "./review.mjs";
import { runFactory } from "./run.mjs";
import { checkCase, parseExact, runCases, settlementViolation, suiteProblem } from "./verify.mjs";

// Approved acceptance suite size for the current slice (S3 add-settlement, including regression case AC-84). S1: 53, S2: 71.
const EXPECTED_CASES = 84;

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const suite = JSON.parse(readFileSync(join(root, "acceptance/cases.json"), "utf8"));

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
  put(TEST_PROJECT, "<Project />\n");
  put(TEST_HARNESS, "// harness\n");
  put("acceptance/cases.json", "{}\n");
  git(repo, ["add", "."]);
  git(repo, ["commit", "-q", "-m", "baseline"]);
  baseline = git(repo, ["rev-parse", "HEAD"]);
});

afterEach(() => cleanup(repo));

const okAgent = async ({ workspace, attempt }) => {
  writeFileSync(join(workspace, APP_DIR, "Program.cs"), `return ${attempt + 1};\n`);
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

test("only maker C# sources are imported", () => {
  put(`${APP_DIR}/extra.targets`, "x");
  put(`${TEST_DIR}/SplitTests.cs`, "// test");
  const { files, rejected } = collectSources(repo);
  assert.deepEqual([...files.keys()], [`${APP_DIR}/Program.cs`, `${TEST_DIR}/SplitTests.cs`]);
  assert.deepEqual(rejected, [`${APP_DIR}/extra.targets`]);
});

test("changes to protected files are detected", () => {
  assert.deepEqual(integrityViolations(repo, baseline), []);
  put("acceptance/cases.json", "[]\n");
  put("Directory.Build.props", "<Project />");
  assert.deepEqual(integrityViolations(repo, baseline), ["Directory.Build.props", "acceptance/cases.json"]);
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
    assert.match(prompt, /FILE src\/ExpenseSplitter\/Program\.cs/);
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
