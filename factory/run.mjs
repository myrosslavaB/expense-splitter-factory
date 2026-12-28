import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { claudeMaker } from "./agents.mjs";
import {
  APP_DIR, APP_PROJECT, ASSET_EXTENSIONS, MAX_ASSET_BYTES, MAX_ATTEMPTS, METHOD, SOURCE_DIRS, TEST_DIR, TEST_HARNESS, TEST_PROJECT, TIMEOUTS,
  WEB_DIR, WEB_PROJECT, WEB_ROOT, assertSandboxReady, cleanup, collectSources, commitCandidate, engineChanges, exportTree, git,
  integrityViolations, isMakerSource, parseArgs, resolveSha, runSandboxed, sandboxBuildArgs, sandboxDescription, sandboxExecArgs, tempDir, writeJson,
} from "./lib.mjs";
import { BLOCKING, reviewCandidate } from "./review.mjs";
import { verifyFromBaseline } from "./verify.mjs";

export const DEFAULT_SLICE = "add-expense-splitting";
const FIXED_FILES = ["global.json", APP_PROJECT, WEB_PROJECT, TEST_PROJECT, TEST_HARNESS];

export function makerPrompt(attempt, feedback) {
  return [
    "Implement the requirements in requirements.md that are not marked Future, for the Expense Splitter .NET 10 solution.",
    `The console engine in ${APP_DIR}/ is complete, verified and read-only. Read it if useful, but do not change, add or delete any file there.`,
    `Write the web adapter as .cs files in ${WEB_DIR}/ and its static files (${ASSET_EXTENSIONS.join(", ")}, at most ${MAX_ASSET_BYTES / 1024} KiB each) in ${WEB_ROOT}/. Other file types are discarded.`,
    `Write unit tests as .cs files in ${TEST_DIR}/. Use the ExpenseSplitter.Tests namespace, mark static parameterless test methods with [UnitTest], and assert with Check.True and Check.Equal from TestHarness.cs. Keep the existing unit tests.`,
    "Do not change the .csproj files, TestHarness.cs, global.json, or requirements.md. Do not add packages.",
    "You can only read and edit files in this workspace. The factory builds and tests your code after you finish.",
    `This is implementation attempt ${attempt} of ${MAX_ATTEMPTS}.`,
    feedback ? `The previous attempt failed. Fix these problems:\n${feedback}` : "",
  ].filter(Boolean).join("\n\n");
}

export async function runUnitTests({ repo, baseline, candidate, evidenceRoot }) {
  assertSandboxReady();
  const work = tempDir("unit");
  try {
    exportTree(repo, baseline, FIXED_FILES, work);
    exportTree(repo, baseline, [APP_DIR], work, (p) => p.endsWith(".cs"));
    exportTree(repo, candidate, SOURCE_DIRS, work, isMakerSource);
    const out = join(work, "out");
    const build = await runSandboxed(sandboxBuildArgs, { hostDir: work, project: TEST_PROJECT }, { timeout: TIMEOUTS.build });
    let result = build;
    if (build.exitCode === 0 && !build.timedOut) {
      result = await runSandboxed(sandboxExecArgs, { outDir: out, dll: "ExpenseSplitter.Tests.dll" }, { timeout: TIMEOUTS.unit });
    }
    const m = result.stdout.match(/UNIT_TESTS total=(\d+) failed=(\d+)/);
    const total = m ? Number(m[1]) : 0;
    const failed = m ? Number(m[2]) : 0;
    const passed = result.exitCode === 0 && !result.timedOut && total > 0 && failed === 0;
    const dir = join(evidenceRoot, candidate);
    mkdirSync(dir, { recursive: true });
    const log = `${build.stdout}${build.stderr}${result === build ? "" : result.stdout + result.stderr}`;
    writeFileSync(join(dir, "unit-tests.log"), log);
    const report = {
      baseline, candidate, passed, total, failed, exitCode: result.exitCode, timedOut: result.timedOut,
      sandbox: sandboxDescription(),
      build: { command: build.command, exitCode: build.exitCode, timedOut: build.timedOut, durationMs: build.durationMs },
      run: result === build ? null : { command: result.command, exitCode: result.exitCode, timedOut: result.timedOut, durationMs: result.durationMs },
    };
    writeJson(join(dir, "unit-tests.json"), report);
    return { ...report, log };
  } finally {
    cleanup(work);
  }
}

function summarize(report, evidenceRoot) {
  const log = (name) => {
    const logPath = join(evidenceRoot, report.candidate ?? "", name);
    return existsSync(logPath) ? readFileSync(logPath, "utf8").slice(0, 4000) : "";
  };
  if (report.engineModified) return `The engine in ${APP_DIR}/ is read-only and must equal the baseline.`;
  if (report.build?.exitCode !== 0) return `The build failed.\n${log("build.log")}`;
  if (report.webBuild && report.webBuild.exitCode !== 0) return `The web project ${WEB_PROJECT} failed to build.\n${log("web-build.log")}`;
  const problems = report.summary?.web?.problems ?? [];
  const failed = report.cases.filter((c) => !c.passed).slice(0, 15).map((c) => `${c.id}: ${c.failure}`);
  const diagnostics = report.summary?.web?.diagnostics ?? [];
  return [...problems.map((p) => `Web suite: ${p}`), ...failed, ...diagnostics.map((d) => `Web stage: ${d}`)].join("\n");
}

export async function runFactory({
  repo, baseline, agent = claudeMaker, verifier = verifyFromBaseline, unitTests = runUnitTests, review = reviewCandidate,
  evidenceRoot = join(repo, "evidence"), agentTimeout = TIMEOUTS.agent, log = console.log, slice = DEFAULT_SLICE,
}) {
  const started = new Date();
  const runId = started.toISOString().replace(/[:.]/g, "-");
  const record = { runId, startedAt: started.toISOString(), method: METHOD, slice, maker: "claude-code", checker: "codex", sandbox: sandboxDescription(), baseline, maxAttempts: MAX_ATTEMPTS, outcome: null, attempts: [] };
  const finish = (outcome, detail) => {
    record.outcome = outcome;
    if (detail) record.detail = detail;
    record.finishedAt = new Date().toISOString();
    record.durationMs = Date.now() - started.getTime();
    writeJson(join(evidenceRoot, "runs", `${runId}.json`), record);
    log(`factory: ${outcome}${detail ? ` (${detail})` : ""}`);
    return record;
  };

  try {
    baseline = resolveSha(repo, baseline);
    record.baseline = baseline;
  } catch (e) {
    return finish("INVALID_START", e.message);
  }
  const dirty = git(repo, ["status", "--porcelain", "--", ".", ":(exclude)evidence"]);
  if (dirty) return finish("INVALID_START", "working tree is not clean");
  const initial = integrityViolations(repo, baseline);
  if (initial.length) return finish("INTEGRITY_VIOLATION", initial.join(", "));

  const branch = `refs/heads/factory/${runId}`;
  record.branch = branch.replace("refs/heads/", "");
  let parent = baseline;
  let feedback = "";

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const workspace = tempDir("maker");
    const entry = { attempt };
    record.attempts.push(entry);
    try {
      exportTree(repo, baseline, ["docs/requirements.md", ...FIXED_FILES], workspace);
      exportTree(repo, baseline, [APP_DIR], workspace, (p) => p.endsWith(".cs"));
      exportTree(repo, parent, SOURCE_DIRS, workspace, isMakerSource);
      copyFileSync(join(workspace, "docs/requirements.md"), join(workspace, "requirements.md"));

      log(`factory: attempt ${attempt}/${MAX_ATTEMPTS}`);
      const result = await agent({ workspace, prompt: makerPrompt(attempt, feedback), timeout: agentTimeout, attempt });
      entry.agent = { command: result.command, exitCode: result.exitCode, timedOut: result.timedOut, durationMs: result.durationMs };
      const logDir = join(evidenceRoot, "runs", runId);
      mkdirSync(logDir, { recursive: true });
      writeFileSync(join(logDir, `attempt-${attempt}.log`), `${result.stdout}\n${result.stderr}`);

      const violations = integrityViolations(repo, baseline);
      if (violations.length) return finish("INTEGRITY_VIOLATION", violations.join(", "));
      if (result.boundaryViolation) return finish("INTEGRITY_VIOLATION", result.boundaryViolation);

      if (result.timedOut || result.exitCode !== 0) {
        entry.result = result.timedOut ? "AGENT_TIMEOUT" : "AGENT_FAILED";
        feedback = `The implementation process ended with ${entry.result}.`;
        continue;
      }

      const engine = engineChanges(workspace, repo, baseline);
      if (engine.length) {
        entry.result = "ENGINE_MODIFIED";
        entry.rejected = engine;
        feedback = `The engine is read-only. Do not change, add or delete files in ${APP_DIR}/. Changed: ${engine.join(", ")}`;
        continue;
      }

      const { files, rejected } = collectSources(workspace);
      if (![...files.keys()].some((f) => f.startsWith(`${WEB_DIR}/`) && f.endsWith(".cs")) || rejected.length) {
        entry.result = "IMPORT_REJECTED";
        entry.rejected = rejected;
        feedback = `Only .cs files in ${SOURCE_DIRS.join(" and ")}, and ${ASSET_EXTENSIONS.join(", ")} files of at most ${MAX_ASSET_BYTES / 1024} KiB in ${WEB_ROOT}, are allowed. Rejected: ${rejected.join(", ") || "no web adapter source files"}`;
        continue;
      }

      const candidate = commitCandidate(repo, baseline, parent, files,
        `factory: attempt ${attempt}\n\nSlice: ${slice}\nBaseline: ${baseline}`);
      git(repo, ["update-ref", branch, candidate]);
      parent = candidate;
      entry.candidate = candidate;

      let report;
      try {
        report = await verifier({ repo, baseline, candidate, evidenceRoot });
      } catch (e) {
        return finish("VERIFIER_FAILED", e.message);
      }
      entry.result = report.verdict;
      entry.summary = report.summary;
      if (report.verdict !== "ACCEPTED") {
        feedback = summarize(report, evidenceRoot);
        continue;
      }

      let unit;
      try {
        unit = await unitTests({ repo, baseline, candidate, evidenceRoot });
      } catch (e) {
        return finish("VERIFIER_FAILED", e.message);
      }
      entry.unitTests = { passed: unit.passed, total: unit.total, failed: unit.failed };
      if (!unit.passed) {
        entry.result = "UNIT_TESTS_FAILED";
        feedback = `Unit tests failed or none were found.\n${(unit.log ?? "").slice(0, 4000)}`;
        continue;
      }

      const reviewed = await review({ repo, baseline, candidate, evidenceRoot });
      entry.review = { status: reviewed.status, blocking: reviewed.blocking ?? null };
      const afterReview = integrityViolations(repo, baseline);
      if (afterReview.length) return finish("INTEGRITY_VIOLATION", afterReview.join(", "));
      if (reviewed.status === "WORKSPACE_MODIFIED") return finish("INTEGRITY_VIOLATION", reviewed.error);
      if (reviewed.status === "FAILED") return finish("REVIEW_FAILED", reviewed.error);
      if (reviewed.status === "APPROVED") {
        record.candidate = candidate;
        return finish("ACCEPTED", candidate);
      }
      entry.result = "REVIEW_CHANGES_REQUESTED";
      feedback = reviewed.findings.filter((f) => BLOCKING.has(f.severity))
        .map((f) => `[${f.severity}] ${f.location}: ${f.description} Evidence: ${f.evidence}`).join("\n");
    } finally {
      cleanup(workspace);
    }
  }
  return finish("ATTEMPTS_EXHAUSTED");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const args = parseArgs(process.argv.slice(2));
    if (args.slice !== undefined && (typeof args.slice !== "string" || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(args.slice))) throw new Error("--slice must be a kebab-case name");
    const record = await runFactory({ repo: process.cwd(), baseline: args.baseline, slice: args.slice ?? DEFAULT_SLICE });
    process.exitCode = record.outcome === "ACCEPTED" ? 0 : 1;
  } catch (e) {
    console.error(e.message);
    process.exitCode = 2;
  }
}
