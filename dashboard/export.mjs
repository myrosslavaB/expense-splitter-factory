// Read-only evidence exporter for the factory dashboard.
// It reads the sanitized evidence committed under evidence/ and a few QA documents, copies only the
// fields the dashboard shows, and scrubs every string again. It never reads evidence-raw/, never writes
// to the repository, and runs Git read-only without optional locks, so it is safe during a factory run.
import { spawnSync } from "node:child_process";
import { loadShaMap } from "./sha-map.mjs";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { presentationData } from "./presentation.mjs";

export const DEFAULT_REPO = resolve(fileURLToPath(new URL("..", import.meta.url)));
const SHA = /^[0-9a-f]{40}$/;

// ---------- scrubbing ----------
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function makeScrubber({ home = homedir(), user = safeUser() } = {}) {
  const rules = [];
  if (home) {
    const variants = new Set([home, home.replace(/\\/g, "/"), home.replace(/\\/g, "\\\\"), home.replace(/^([A-Za-z]):/, (m, d) => `/${d.toLowerCase()}`).replace(/\\/g, "/")]);
    for (const v of variants) rules.push([new RegExp(esc(v), "gi"), "%USERPROFILE%"]);
  }
  if (user && user.length > 2) rules.push([new RegExp(esc(user), "gi"), "<user>"]);
  rules.push([/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "<email>"]);
  const scrub = (v) => {
    if (typeof v === "string") return rules.reduce((s, [re, to]) => s.replace(re, to), v);
    if (Array.isArray(v)) return v.map(scrub);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, scrub(x)]));
    return v;
  };
  return scrub;
}
function safeUser() { try { return userInfo().username; } catch { return ""; } }

// ---------- reading helpers ----------
function readJson(repo, rel) {
  const path = join(repo, rel);
  if (!existsSync(path)) return { missing: rel };
  try { return { value: JSON.parse(readFileSync(path, "utf8")), path: rel }; }
  catch (e) { return { invalid: rel, error: e.message }; }
}
const listDir = (repo, rel) => (existsSync(join(repo, rel)) ? readdirSync(join(repo, rel)).sort() : []);
const isDir = (repo, rel) => existsSync(join(repo, rel)) && statSync(join(repo, rel)).isDirectory();

const shaMaps = new Map();
const shaMap = (repo) => { if (!shaMaps.has(repo)) shaMaps.set(repo, loadShaMap(repo)); return shaMaps.get(repo); };
function git(repo, args) {
  const m = shaMap(repo);
  const r = spawnSync("git", ["--no-optional-locks", ...args.map(m.arg)], { cwd: repo, encoding: "utf8" });
  return r.status === 0 ? m.output(r.stdout.trim()) : null;
}
const commitInfo = (repo, sha) => {
  if (!sha || !SHA.test(sha)) return null;
  const out = git(repo, ["log", "-1", "--format=%H%x00%cI%x00%B", sha]);
  if (!out) return { sha, exists: false };
  const [full, date, body] = out.split("\0");
  return { sha: full, exists: true, committedAt: date, subject: body.split("\n")[0], slice: /^Slice: (.+)$/m.exec(body)?.[1] ?? null };
};

// ---------- sections ----------
function overview(repo, runs, readiness) {
  const branch = git(repo, ["branch", "--show-current"]) || null;
  const head = git(repo, ["rev-parse", "HEAD"]);
  const tags = (git(repo, ["for-each-ref", "--format=%(refname:short)%00%(*objectname)%00%(objectname)", "refs/tags"]) ?? "")
    .split("\n").filter(Boolean).map((l) => { const [name, peeled, obj] = l.split("\0"); return { name, commit: peeled || obj }; });
  const factoryBranches = (git(repo, ["for-each-ref", "--format=%(refname:short)%00%(objectname)", "refs/heads/factory"]) ?? "")
    .split("\n").filter(Boolean).map((l) => { const [name, commit] = l.split("\0"); return { name, commit }; });
  const latestRun = [...runs].filter((r) => r.startedAt).sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0] ?? null;
  const latestReady = [...readiness].sort((a, b) => (b.committedAt ?? "").localeCompare(a.committedAt ?? ""))[0] ?? null;
  return {
    branch, head, tags, factoryBranches,
    currentBaseline: latestRun ? { sha: latestRun.baseline, slice: latestRun.slice, source: `latest run ${latestRun.runId}` }
      : latestReady ? { sha: latestReady.baseline, slice: latestReady.slice, source: "latest baseline readiness record" } : null,
  };
}

async function factoryConfig(repo) {
  try {
    const lib = await import(pathToFileURL(join(repo, "factory/lib.mjs")).href);
    return { method: lib.METHOD, maxAttempts: lib.MAX_ATTEMPTS, timeoutsMs: lib.TIMEOUTS, sandbox: lib.SANDBOX ?? null, protectedPaths: lib.PROTECTED };
  } catch (e) { return { error: `factory/lib.mjs could not be read: ${e.message}` }; }
}

function candidateEvidence(repo, sha) {
  const base = `evidence/${sha}`;
  const v = readJson(repo, `${base}/verification.json`);
  const u = readJson(repo, `${base}/unit-tests.json`);
  const r = readJson(repo, `${base}/review.json`);
  const c = readJson(repo, `${base}/unit-test-comparison.json`);
  return {
    verification: v.value ? slimVerification(v.value) : null,
    unitTests: u.value ? {
      passed: u.value.passed, total: u.value.total, failed: u.value.failed, exitCode: u.value.exitCode, timedOut: u.value.timedOut,
      build: u.value.build ? pick(u.value.build, ["exitCode", "timedOut", "durationMs"]) : null,
      run: u.value.run ? pick(u.value.run, ["exitCode", "timedOut", "durationMs"]) : null,
    } : null,
    review: r.value ? {
      status: r.value.status, exitCode: r.value.exitCode, timedOut: r.value.timedOut, workspaceUnchanged: r.value.workspaceUnchanged,
      blocking: r.value.blocking, summary: r.value.summary, durationMs: r.value.durationMs ?? null,
      findings: (r.value.findings ?? []).map((f) => pick(f, ["severity", "category", "location", "description", "evidence"])),
    } : null,
    unitTestComparison: c.value ? pick(c.value, ["v1Tests", "candidateTests", "v1TestsMissingInCandidate", "deletedOrReplacedLinesInV1TestFiles", "addedTests", "conclusion", "note"]) : null,
    files: { verification: v.path ?? null, unitTests: u.path ?? null, review: r.path ?? null, unitTestComparison: c.path ?? null },
    missing: [v, u, r].filter((x) => x.missing || x.invalid).map((x) => x.missing ?? `${x.invalid} (invalid JSON)`),
  };
}
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o?.[k] !== undefined).map((k) => [k, o[k]]));
function slimVerification(v) {
  return {
    verdict: v.verdict, baseline: v.baseline, candidate: v.candidate, summary: v.summary,
    build: v.build ? pick(v.build, ["exitCode", "timedOut", "durationMs"]) : null,
    tools: v.tools ?? null,
    cases: (v.cases ?? []).map((c) => pick(c, ["id", "requirements", "passed", "failure", "exitCode", "durationMs"])),
  };
}

// Pipeline stages for one attempt. "not-run" means the runner stopped before the stage, which the
// attempt result explains; "missing" means the stage ran but its evidence file is absent.
function pipeline(attempt, ev) {
  const st = (status, detail, durationMs = null) => ({ status, detail, durationMs });
  const stages = [];
  const a = attempt.agent;
  stages.push({ id: "maker", name: "Claude Code", ...(a ? st(a.timedOut ? "fail" : a.exitCode === 0 ? "pass" : "fail", a.timedOut ? "timed out" : `exit ${a.exitCode}`, a.durationMs) : st("missing", "no agent record")) });
  const reached = (key) => attempt[key] !== undefined;
  if (!attempt.candidate) {
    for (const [id, name] of [["build", "Build"], ["acceptance", "Acceptance tests"], ["unit", "Unit tests"], ["review", "Codex review"]]) stages.push({ id, name, ...st("not-run", attempt.result ?? "no candidate") });
    return stages;
  }
  const v = ev?.verification;
  stages.push({ id: "build", name: "Build", ...(v?.build ? st(v.build.exitCode === 0 ? "pass" : "fail", `exit ${v.build.exitCode}`, v.build.durationMs ?? null) : st("missing", "verification evidence not found")) });
  stages.push({ id: "acceptance", name: "Acceptance tests", ...(v ? st(v.verdict === "ACCEPTED" ? "pass" : "fail", `${v.verdict} ${v.summary?.passed ?? "?"}/${v.summary?.expected ?? v.summary?.total ?? "?"}`, v.cases?.reduce((s, c) => s + (c.durationMs ?? 0), 0) || null) : st("missing", "verification evidence not found")) });
  if (!reached("unitTests")) stages.push({ id: "unit", name: "Unit tests", ...st("not-run", "stopped after acceptance tests") });
  else {
    const u = ev?.unitTests;
    const ms = u ? (u.build?.durationMs ?? 0) + (u.run?.durationMs ?? 0) || null : null;
    stages.push({ id: "unit", name: "Unit tests", ...(u ? st(u.passed ? "pass" : "fail", `${u.total - u.failed}/${u.total} passed`, ms) : st(attempt.unitTests.passed ? "pass" : "fail", `${attempt.unitTests.total - attempt.unitTests.failed}/${attempt.unitTests.total} (run record only; evidence file missing)`)) });
  }
  if (!reached("review")) stages.push({ id: "review", name: "Codex review", ...st("not-run", "stopped before review") });
  else {
    const r = ev?.review;
    const status = (r?.status ?? attempt.review.status) === "APPROVED" ? "pass" : "fail";
    stages.push({ id: "review", name: "Codex review", ...st(status, `${r?.status ?? attempt.review.status}, ${r?.findings?.length ?? "?"} finding(s), ${r?.blocking ?? attempt.review.blocking ?? "?"} blocking${r ? "" : " (evidence file missing)"}`, r?.durationMs ?? null) });
  }
  return stages;
}

function runs(repo) {
  const dir = "evidence/runs";
  const names = listDir(repo, dir);
  const out = [];
  for (const f of names.filter((n) => n.endsWith(".json"))) {
    const runId = f.slice(0, -5);
    const rec = readJson(repo, `${dir}/${f}`);
    if (!rec.value) { out.push({ runId, state: "invalid", error: rec.error ?? "unreadable" }); continue; }
    const r = rec.value;
    const attempts = (r.attempts ?? []).map((a) => {
      const ev = a.candidate && SHA.test(a.candidate) ? candidateEvidence(repo, a.candidate) : null;
      const commit = commitInfo(repo, a.candidate);
      return {
        attempt: a.attempt, result: a.result ?? null, candidate: a.candidate ?? null, candidateCommit: commit,
        agent: a.agent ? pick(a.agent, ["exitCode", "timedOut", "durationMs"]) : null,
        summary: a.summary ?? null, unitTests: a.unitTests ?? null, review: a.review ?? null, rejected: a.rejected ?? null,
        pipeline: pipeline(a, ev), evidence: ev,
        attemptLog: existsSync(join(repo, dir, runId, `attempt-${a.attempt}.log`)) ? `${dir}/${runId}/attempt-${a.attempt}.log` : null,
      };
    });
    const finalCommit = commitInfo(repo, r.candidate);
    out.push({
      runId, state: "finished", file: `${dir}/${f}`,
      startedAt: r.startedAt ?? null, finishedAt: r.finishedAt ?? null, durationMs: r.durationMs ?? null,
      slice: r.slice ?? finalCommit?.slice ?? attempts.find((a) => a.candidateCommit?.slice)?.candidateCommit.slice ?? null,
      sliceSource: r.slice ? "run record" : (finalCommit?.slice || attempts.some((a) => a.candidateCommit?.slice)) ? "candidate commit message" : null,
      baseline: r.baseline, maxAttempts: r.maxAttempts ?? null, outcome: r.outcome, detail: r.detail ?? null,
      maker: r.maker ?? null, checker: r.checker ?? null, sandbox: r.sandbox ?? null, branch: r.branch ?? null, candidate: r.candidate ?? null,
      attempts, stopCondition: stopCondition(r),
    });
  }
  // A run directory without a run record is still running, or was interrupted.
  for (const d of names.filter((n) => !n.endsWith(".json") && isDir(repo, `${dir}/${n}`) && !names.includes(`${n}.json`))) {
    const logs = listDir(repo, `${dir}/${d}`).filter((n) => /^attempt-\d+\.log$/.test(n));
    out.push({ runId: d, state: "in-progress-or-interrupted", attemptLogs: logs.length, outcome: null, attempts: [] });
  }
  return out.sort((a, b) => (a.runId < b.runId ? 1 : -1));
}

// Why a finished run stopped, in the words of the factory's stop conditions (FAC-7). Derived only from the
// run record; an outcome the dashboard doesn't know is shown as recorded.
const STOP_CONDITIONS = {
  ACCEPTED: "A candidate passed acceptance tests, unit tests and review",
  ATTEMPTS_EXHAUSTED: "Every attempt allowed failed",
  INTEGRITY_VIOLATION: "Protected files changed, the maker had unexpected tools, or the review workspace changed",
  REVIEW_FAILED: "The review failed, timed out or returned invalid output",
  INVALID_START: "The working tree was not clean or the baseline was invalid",
};
function stopCondition(r) {
  const failed = (r.attempts ?? []).filter((a) => a.result !== "ACCEPTED").length;
  return {
    outcome: r.outcome ?? null, text: STOP_CONDITIONS[r.outcome] ?? (r.outcome ? `Outcome ${r.outcome}` : "No outcome recorded"),
    attemptsUsed: (r.attempts ?? []).length, attemptsFailed: failed, maxAttempts: r.maxAttempts ?? null,
  };
}

// Totals over finished runs: accepted runs, rejected runs (any other outcome) and attempt results.
export function runSummary(runList) {
  const finished = runList.filter((r) => r.state === "finished");
  const attempts = finished.flatMap((r) => r.attempts);
  const byResult = {};
  for (const a of attempts) byResult[a.result ?? "NO_RESULT"] = (byResult[a.result ?? "NO_RESULT"] ?? 0) + 1;
  const byOutcome = {};
  for (const r of finished) byOutcome[r.outcome ?? "NO_OUTCOME"] = (byOutcome[r.outcome ?? "NO_OUTCOME"] ?? 0) + 1;
  return {
    runs: finished.length, accepted: finished.filter((r) => r.outcome === "ACCEPTED").length,
    rejected: finished.filter((r) => r.outcome !== "ACCEPTED").length, byOutcome,
    attempts: attempts.length, attemptResults: byResult,
    acceptedOnFirstAttempt: finished.filter((r) => r.outcome === "ACCEPTED" && r.attempts.length === 1).length,
    unfinished: runList.length - finished.length,
  };
}

function experiments(repo) {
  return listDir(repo, "evidence/experiments").filter((n) => isDir(repo, `evidence/experiments/${n}`)).map((name) => {
    const base = `evidence/experiments/${name}`;
    const at = readJson(repo, `${base}/attribution.json`);
    const cr = readJson(repo, `${base}/console-runs.json`);
    if (!at.value) return { name, missing: [at.missing ?? at.invalid] };
    const a = at.value;
    const side = (sha) => {
      const v = readJson(repo, `${base}/${sha}/verification.json`);
      const run = (cr.value ?? []).find((x) => x.candidate === sha);
      return {
        candidate: sha, commit: commitInfo(repo, sha),
        verification: v.value ? slimVerification(v.value) : null,
        command: run?.command ?? null, exitCode: run?.exitCode ?? null, durationMs: run?.durationMs ?? null, startedAt: run?.startedAt ?? null,
        missing: v.value ? [] : [v.missing ?? v.invalid],
      };
    };
    return {
      name, title: a.experiment, method: a.method, baseline: a.baseline, defectBranch: a.defectBranch ?? null,
      acceptanceSuite: a.acceptanceSuite ?? null, verifierSource: a.verifierSource ?? null,
      conclusion: a.conclusion, checks: a.checks, failedCases: a.failedCases, casesWithRemainder: a.casesWithRemainder ?? null,
      defective: side(a.defectiveCandidate), accepted: side(a.acceptedCandidate),
      cases: (a.cases ?? []).map((c) => pick(c, ["id", "kind", "remainder", "acceptedPassed", "defectivePassed", "defectiveFailure", "defectiveOutputMatchesPrediction", "sameResultAsAccepted"])),
    };
  });
}

function readinessRecords(repo) {
  return listDir(repo, "evidence/baselines").filter((n) => isDir(repo, `evidence/baselines/${n}`)).map((name) => {
    const r = readJson(repo, `evidence/baselines/${name}/readiness.json`);
    if (!r.value) return { name, missing: [r.missing ?? r.invalid] };
    const x = r.value;
    return {
      name, baseline: x.baseline, slice: x.slice, expectedCaseCount: x.expectedCaseCount, caseRanges: x.caseRanges ?? null,
      pendingSlices: x.pendingSlices ?? null, gates: (x.gates ?? []).map((g) => pick(g, ["command", "exitCode", "durationMs", "result", "note", "interpretation", "newCasesFailed", "newCasesPassedOnV1", "v1CasesFailed"])),
      checks: x.checks ?? null, launchCommand: x.launchCommand ?? null, committedAt: commitInfo(repo, x.baseline)?.committedAt ?? null,
    };
  });
}

// Capability plan: the plan's own status text plus the status the evidence supports.
function capabilities(repo, runList, tags) {
  const plan = existsSync(join(repo, "docs/mvp-capability-plan.md")) ? readFileSync(join(repo, "docs/mvp-capability-plan.md"), "utf8") : null;
  if (!plan) return { missing: ["docs/mvp-capability-plan.md"], slices: [] };
  const rows = plan.split("\n").filter((l) => /^\|\s*[a-z][a-z0-9-]*\s*\|/.test(l)).map((l) => l.split("|").slice(1, -1).map((c) => c.trim()));
  const header = plan.split("\n").find((l) => /^\|\s*Slice\s*\|/.test(l))?.split("|").slice(1, -1).map((c) => c.trim()) ?? [];
  const col = (name) => header.findIndex((h) => h.toLowerCase().startsWith(name));
  const slices = rows.map((c) => {
    const slice = c[col("slice")];
    const accepted = runList.filter((r) => r.slice === slice && r.outcome === "ACCEPTED").sort((a, b) => (a.runId < b.runId ? 1 : -1))[0];
    const attemptedRuns = runList.filter((r) => r.slice === slice);
    const tag = accepted ? tags.find((t) => t.commit === accepted.candidate) : null;
    const casesText = c[col("acceptance")] ?? "";
    return {
      slice, capability: c[col("capability")], requirements: (c[col("requirements")] ?? "").split(",").map((s) => s.trim()).filter(Boolean),
      acceptanceCases: casesText, expectedSuiteSize: Number(/\((\d+)\)/.exec(casesText)?.[1]) || null, planStatus: c[col("status")] ?? null,
      evidenceStatus: accepted ? "accepted" : attemptedRuns.length ? "attempted" : "no-evidence",
      deferred: !accepted && /\bdeferred\b/i.test(c[col("status")] ?? ""),
      acceptedRun: accepted ? { runId: accepted.runId, candidate: accepted.candidate, baseline: accepted.baseline, attempts: accepted.attempts.length, durationMs: accepted.durationMs } : null,
      runs: attemptedRuns.map((r) => ({ runId: r.runId, outcome: r.outcome })), tag: tag?.name ?? null,
    };
  });
  return { source: "docs/mvp-capability-plan.md", slices };
}

function verification(repo) {
  const pre = readJson(repo, "docs/qa/preflight.json");
  const p = pre.value;
  const probes = listDir(repo, "evidence/reviewer-permission-probe").filter((n) => isDir(repo, `evidence/reviewer-permission-probe/${n}`)).map((name) => {
    const r = readJson(repo, `evidence/reviewer-permission-probe/${name}/result.json`);
    if (!r.value) return { name, missing: [r.missing ?? r.invalid] };
    const x = r.value;
    return {
      name, startedAt: x.startedAt, durationMs: x.durationMs, codexVersion: x.codexVersion, exitCode: x.exitCode, verdict: x.verdict,
      attempted: x.attempted, violations: x.violations, checks: x.checks,
      toolItems: (x.toolItems ?? []).map((t) => pick(t, ["type", "status", "tool", "exit_code"])), reviewSummary: x.reviewSummary,
    };
  });
  return {
    preflight: p ? {
      file: "docs/qa/preflight.json", passed: p.passed, at: p.at, versions: p.versions,
      checks: (p.checks ?? []).map((c) => ({ ...pick(c, ["name", "passed", "detail"]), group: c.name.split(":")[0] })),
      sandbox: p.sandbox ? pick(p.sandbox, ["engine", "sdkImage", "runtimeImage", "user", "network", "rootFileSystem", "capabilities", "hostEnvironment", "mounts", "probe"]) : null,
    } : null,
    missing: pre.value ? [] : [pre.missing ?? pre.invalid],
    reviewerPermissionProbes: probes,
  };
}

export async function buildEvidence({ repo = DEFAULT_REPO, scrub = makeScrubber() } = {}) {
  const runList = runs(repo);
  const readiness = readinessRecords(repo);
  const ov = overview(repo, runList, readiness);
  const factory = await factoryConfig(repo), exps = experiments(repo), ver = verification(repo);
  const data = {
    schema: 1, generatedAt: new Date().toISOString(),
    sources: "Sanitized evidence committed under evidence/, docs/qa/preflight.json, docs/mvp-capability-plan.md, factory/lib.mjs constants and Git refs. evidence-raw/ is never read.",
    overview: ov, factory, runSummary: runSummary(runList), runs: runList, baselines: readiness,
    experiments: exps, capabilities: capabilities(repo, runList, ov.tags), verification: ver,
    presentation: await presentationData({ repo, runs: runList, experiments: exps, factory, verification: ver, tags: ov.tags }),
    sanitization: existsSync(join(repo, "evidence/SANITIZATION.json")) ? "evidence/SANITIZATION.json present" : "no sanitization manifest found",
  };
  return scrub(data);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const data = await buildEvidence();
  process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
}
