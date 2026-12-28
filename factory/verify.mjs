import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  APP_DIR, APP_PROJECT, METHOD, TIMEOUTS, assertSandboxReady, cleanup, exportTree, parseArgs, resolveSha, runSandboxed,
  sandboxBuildArgs, sandboxDescription, sandboxExecArgs, tempDir, toolVersion, writeJson,
} from "./lib.mjs";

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
    return null;
  } catch (e) {
    return `invalid output: ${e.message}`;
  }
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

export async function verify({ repo, baseline, candidate, evidenceRoot }) {
  const here = resolve(fileURLToPath(new URL("..", import.meta.url)));
  const suite = JSON.parse(readFileSync(join(here, "acceptance/cases.json"), "utf8"));
  if (suite.method !== METHOD || !suite.cases?.length) throw new Error("acceptance suite is missing or empty");

  assertSandboxReady();
  const work = tempDir("verify");
  try {
    exportTree(repo, baseline, ["global.json", APP_PROJECT], work);
    const sources = exportTree(repo, candidate, [APP_DIR], work, (p) => p.endsWith(".cs"));
    const outDir = join(work, "out");
    const build = await runSandboxed(sandboxBuildArgs, { hostDir: work, project: APP_PROJECT }, { timeout: TIMEOUTS.build });
    let cases = [];
    if (build.exitCode === 0 && !build.timedOut) {
      cases = await runCases(suite.cases, (input, args) =>
        runSandboxed(sandboxExecArgs, { outDir, dll: "ExpenseSplitter.dll", args }, { input, timeout: TIMEOUTS.case }));
    }
    const passed = cases.filter((c) => c.passed).length;
    const accepted = cases.length === suite.cases.length && passed === cases.length;
    const report = {
      method: METHOD,
      verdict: accepted ? "ACCEPTED" : "REJECTED",
      baseline,
      candidate,
      sources,
      tools: { node: process.version, docker: toolVersion("docker"), git: toolVersion("git") },
      sandbox: sandboxDescription(),
      build: { command: build.command, exitCode: build.exitCode, timedOut: build.timedOut, durationMs: build.durationMs },
      caseCommand: sandboxExecArgs({ name: "<per-case>", outDir: "<build-output>", dll: "ExpenseSplitter.dll" }).join(" "),
      summary: { total: suite.cases.length, executed: cases.length, passed, failed: cases.length - passed },
      cases,
    };
    const dir = join(evidenceRoot, candidate);
    mkdirSync(dir, { recursive: true });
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
