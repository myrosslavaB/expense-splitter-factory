import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  APP_DIR, APP_PROJECT, METHOD, TIMEOUTS, WEB_DIR, WEB_PROJECT, assertSandboxReady, cleanup, exportTree, git, isMakerSource, parseArgs,
  resolveSha, runSandboxed, sandboxBuildArgs, sandboxDescription, sandboxExecArgs, tempDir, toolVersion, writeJson,
} from "./lib.mjs";
import { runWebStage, webSuiteProblem } from "./web-verify.mjs";

// Parse JSON while keeping integers exact.
export function parseExact(text) {
  return JSON.parse(text, (key, value, context) => {
    if (typeof value !== "number") return value;
    if (!/^-?(0|[1-9][0-9]*)$/.test(context.source)) throw new Error(`non-integer number ${context.source}`);
    return BigInt(context.source);
  });
}

function canonical(value) {
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

// Independent settlement check: every transfer is positive and between two different listed
// participants, and applying all transfers brings every balance to zero.
export function settlementViolation(actual) {
  if (!Array.isArray(actual.settlements)) return "settlement violated: settlements is not an array";
  const balances = new Map(actual.participants.map((p) => [p.id, p.balance]));
  for (const [i, t] of actual.settlements.entries()) {
    if (!t || typeof t !== "object" || Array.isArray(t) || Object.keys(t).sort().join() !== "amount,from,to"
      || ![t.from, t.to, t.amount].every((v) => typeof v === "bigint")) return `settlement violated: transfer ${i} is malformed`;
    if (!balances.has(t.from) || !balances.has(t.to)) return `settlement violated: transfer ${i} names an unknown participant`;
    if (t.from === t.to) return `settlement violated: transfer ${i} pays itself`;
    if (t.amount < 1n) return `settlement violated: transfer ${i} is not positive`;
    balances.set(t.from, balances.get(t.from) + t.amount);
    balances.set(t.to, balances.get(t.to) - t.amount);
  }
  const open = [...balances].filter(([, b]) => b !== 0n).map(([id]) => id);
  return open.length ? `settlement violated: balances not zero for ${open.join(",")}` : null;
}

export function checkCase(testCase, result) {
  if (result.timedOut) return "timed out";
  try {
    if (testCase.expect.error) {
      if (result.exitCode !== 2) return `expected exit code 2, got ${result.exitCode}`;
      if (result.stdout !== "") return "expected empty stdout";
      const doc = parseExact(result.stderr);
      if (Object.keys(doc).join() !== "error") return "unexpected error document";
      const { code, message } = doc.error;
      if (Object.keys(doc.error).sort().join() !== "code,message") return "unexpected error fields";
      if (code !== testCase.expect.error) return `expected ${testCase.expect.error}, got ${code}`;
      if (typeof message !== "string" || message.trim() === "") return "expected a non-empty message";
      return null;
    }
    if (result.exitCode !== 0) return `expected exit code 0, got ${result.exitCode}`;
    if (result.stderr !== "") return "expected empty stderr";
    const actual = parseExact(result.stdout);
    const expected = parseExact(testCase.expect.output);
    if (canonical(actual) !== canonical(expected)) return `output mismatch: ${canonical(actual)}`;
    const sum = (k) => actual.participants.reduce((s, p) => s + p[k], 0n);
    if (sum("share") !== actual.total || sum("paid") !== actual.total || sum("balance") !== 0n) return "invariant violated";
    if ("settlements" in actual) return settlementViolation(actual);
    return null;
  } catch (e) {
    return `invalid output: ${e.message}`;
  }
}

// The suite must declare its expected size and contain exactly AC-1..AC-n, so missing cases fail.
export function suiteProblem(suite) {
  if (suite?.method !== METHOD) return "acceptance suite method is not acceptance-test";
  const n = suite.expectedCaseCount;
  if (!Number.isInteger(n) || n < 1) return "acceptance suite does not declare expectedCaseCount";
  const ids = (suite.cases ?? []).map((c) => c?.id);
  if (ids.length !== n) return `acceptance suite has ${ids.length} cases, expected ${n}`;
  const bad = ids.findIndex((id, i) => id !== `AC-${i + 1}`);
  if (bad >= 0) return `acceptance suite case ${bad + 1} is ${ids[bad]}, expected AC-${bad + 1}`;
  return null;
}

export async function runCases(cases, invoke) {
  const results = [];
  for (const c of cases) {
    const first = await invoke(c.input, c.args ?? []);
    let failure = checkCase(c, first);
    if (!failure && c.repeat) {
      const second = await invoke(c.input, c.args ?? []);
      if (second.stdout !== first.stdout || second.exitCode !== first.exitCode) failure = "output is not repeatable";
    }
    results.push({
      id: c.id,
      requirements: c.requirements,
      passed: !failure,
      failure,
      exitCode: first.exitCode,
      durationMs: first.durationMs,
      stdout: first.stdout.slice(0, 2000),
      stderr: first.stderr.slice(0, 2000),
    });
  }
  return results;
}

// F5: the candidate's engine tree must be the baseline's engine tree.
export function engineModified(repo, baseline, candidate) {
  const tree = (sha) => { try { return git(repo, ["rev-parse", `${sha}:${APP_DIR}`]); } catch { return null; } };
  return tree(baseline) !== tree(candidate);
}

const buildSummary = (b) => (b ? { command: b.command, exitCode: b.exitCode, timedOut: b.timedOut, durationMs: b.durationMs } : null);

export async function verify({ repo, baseline, candidate, evidenceRoot, webStage = runWebStage }) {
  const here = resolve(fileURLToPath(new URL("..", import.meta.url)));
  const suite = JSON.parse(readFileSync(join(here, "acceptance/cases.json"), "utf8"));
  const problem = suiteProblem(suite);
  if (problem) throw new Error(problem);
  const webSuite = JSON.parse(readFileSync(join(here, "acceptance/web/suite.json"), "utf8"));
  const webProblem = webSuiteProblem(webSuite);
  if (webProblem) throw new Error(webProblem);
  const expected = suite.expectedCaseCount + webSuite.expectedCaseCount;

  assertSandboxReady();
  const work = tempDir("verify");
  const dir = join(evidenceRoot, candidate);
  mkdirSync(dir, { recursive: true });
  try {
    // F5: the engine is always built from the baseline. The candidate contributes only the web adapter.
    exportTree(repo, baseline, ["global.json", APP_PROJECT, APP_DIR, WEB_PROJECT], work, (p) => p === "global.json" || p.endsWith(".csproj") || p.endsWith(".cs"));
    const sources = exportTree(repo, candidate, [WEB_DIR], work, (p) => isMakerSource(p));
    const engineChanged = engineModified(repo, baseline, candidate);
    const build = await runSandboxed(sandboxBuildArgs, { hostDir: work, project: APP_PROJECT }, { timeout: TIMEOUTS.build });
    let cases = [];
    if (build.exitCode === 0 && !build.timedOut) {
      cases = await runCases(suite.cases, (input, args) =>
        runSandboxed(sandboxExecArgs, { outDir: join(work, "out"), dll: "ExpenseSplitter.dll", args }, { input, timeout: TIMEOUTS.case }));
    }
    let webBuild = null;
    let web = null;
    if (!engineChanged) {
      const webWork = tempDir("verify-web");
      try {
        exportTree(repo, baseline, ["global.json", APP_PROJECT, APP_DIR, WEB_PROJECT], webWork, (p) => p === "global.json" || p.endsWith(".csproj") || p.endsWith(".cs"));
        exportTree(repo, candidate, [WEB_DIR], webWork, (p) => isMakerSource(p));
        webBuild = await runSandboxed(sandboxBuildArgs, { hostDir: webWork, project: WEB_PROJECT }, { timeout: TIMEOUTS.build });
        writeFileSync(join(dir, "web-build.log"), webBuild.stdout + webBuild.stderr);
        if (webBuild.exitCode === 0 && !webBuild.timedOut) {
          web = await webStage({ outDir: join(webWork, "out"), suiteDir: join(here, "acceptance"), nodeModules: join(repo, "node_modules"), evidenceDir: dir });
        }
      } finally {
        cleanup(webWork);
      }
    }
    const webCases = web?.cases ?? webSuite.cases.map((c) => ({
      id: c.id, requirements: c.requirements, passed: false,
      failure: engineChanged ? "the engine differs from the baseline" : "the web project did not build", durationMs: null,
    }));
    const all = [...cases, ...webCases];
    const executed = cases.length + (web ? web.executed : 0);
    const passed = all.filter((c) => c.passed).length;
    const accepted = !engineChanged && cases.length === suite.expectedCaseCount && web?.verdict === "ACCEPTED"
      && all.length === expected && passed === expected;
    const report = {
      method: METHOD,
      verdict: accepted ? "ACCEPTED" : "REJECTED",
      baseline,
      candidate,
      sources,
      engineModified: engineChanged,
      tools: { node: process.version, docker: toolVersion("docker"), git: toolVersion("git") },
      sandbox: sandboxDescription(),
      build: buildSummary(build),
      webBuild: buildSummary(webBuild),
      caseCommand: sandboxExecArgs({ name: "<per-case>", outDir: "<build-output>", dll: "ExpenseSplitter.dll" }).join(" "),
      summary: {
        expected, total: suite.cases.length + webSuite.cases.length, executed, passed, failed: all.length - passed,
        console: { expected: suite.expectedCaseCount, executed: cases.length, passed: cases.filter((c) => c.passed).length },
        web: { expected: webSuite.expectedCaseCount, executed: web?.executed ?? 0, passed: webCases.filter((c) => c.passed).length, verdict: web?.verdict ?? "NOT_RUN", problems: web?.problems ?? [], diagnostics: web?.diagnostics ?? [] },
      },
      cases: all,
    };
    writeJson(join(dir, "verification.json"), report);
    writeFileSync(join(dir, "build.log"), build.stdout + build.stderr);
    return report;
  } finally {
    cleanup(work);
  }
}

// Run the verifier stored in the baseline commit.
export function verifyFromBaseline({ repo, baseline, candidate, evidenceRoot = join(repo, "evidence") }) {
  const pinned = tempDir("baseline");
  try {
    exportTree(repo, baseline, ["factory", "acceptance"], pinned);
    const reportPath = join(evidenceRoot, candidate, "verification.json");
    rmSync(reportPath, { force: true });
    const r = spawnSync(process.execPath, [join(pinned, "factory/verify.mjs"), "--pinned", "--repo", repo,
      "--baseline", baseline, "--candidate", candidate, "--evidence", evidenceRoot], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    if ((r.status !== 0 && r.status !== 1) || !existsSync(reportPath)) throw new Error(`verifier failed: ${r.stderr}`);
    const report = JSON.parse(readFileSync(reportPath, "utf8"));
    if (report.baseline !== baseline || report.candidate !== candidate) throw new Error("stale verification evidence");
    return report;
  } finally {
    cleanup(pinned);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const args = parseArgs(process.argv.slice(2));
    const repo = resolve(args.repo ?? process.cwd());
    const baseline = resolveSha(repo, args.baseline);
    const candidate = resolveSha(repo, args.candidate);
    const evidenceRoot = resolve(args.evidence ?? join(repo, "evidence"));
    const report = args.pinned
      ? await verify({ repo, baseline, candidate, evidenceRoot })
      : verifyFromBaseline({ repo, baseline, candidate, evidenceRoot });
    console.log(`${METHOD}: ${report.verdict} candidate=${candidate} baseline=${baseline} passed=${report.summary.passed}/${report.summary.total}`);
    process.exitCode = report.verdict === "ACCEPTED" ? 0 : 1;
  } catch (e) {
    console.error(e.message);
    process.exitCode = 2;
  }
}
