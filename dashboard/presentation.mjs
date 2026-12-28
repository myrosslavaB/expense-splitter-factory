// Data for the dashboard's presentation mode (dashboard/public/demo.html).
// Every value comes from committed, sanitized evidence, the specification documents, Git, or the factory's own
// argument builders (imported, never executed). Nothing is estimated: a value the evidence doesn't hold is null and
// the page shows it as "not recorded". Raw logs, prompts and evidence-raw/ are never read.
import { spawnSync } from "node:child_process";
import { loadShaMap } from "./sha-map.mjs";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// The product screen shows one recorded verification case. AC-83 is the release-suite case whose input combines a
// pooled expense, an equal split, a weighted split and a settlement request; the exporter checks that before using it.
export const PRODUCT_CASE = "AC-83";
const RELEASE_DIR = "evidence/release/v2.0.0";

const readJson = (repo, rel) => {
  try { return JSON.parse(readFileSync(join(repo, rel), "utf8")); } catch { return null; }
};
const readText = (repo, rel) => (existsSync(join(repo, rel)) ? readFileSync(join(repo, rel), "utf8") : null);
const git = (repo, args) => {
  const m = loadShaMap(repo);
  const r = spawnSync("git", ["--no-optional-locks", ...args.map(m.arg)], { cwd: repo, encoding: "utf8", maxBuffer: 64 << 20 });
  return r.status === 0 ? m.output(r.stdout) : null;
};
const ratio = (s) => (s ? { passed: s.passed ?? null, expected: s.expected ?? s.total ?? null } : null);

function intro(repo) {
  // The delivered product's specification, as tagged in the release.
  const req = git(repo, ["show", "v2.0.0:docs/requirements.md"]) ?? readText(repo, "docs/requirements.md");
  const fac = readText(repo, "docs/factory-requirements.md");
  const overview = req ? (/## 1\. Overview\s+([\s\S]*?)\n## /.exec(req)?.[1] ?? "").trim().split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean) : [];
  const counts = {};
  for (const m of (req ?? "").matchAll(/^\|\s*(N?FR)-\d+\s*\|\s*(MVP|v\d[\w.]*|Future)\s*\|/gm)) {
    const key = `${m[1]} · ${m[2]}`;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return {
    source: "v2.0.0:docs/requirements.md, docs/factory-requirements.md",
    overview,
    requirementCounts: counts,
    factoryRequirements: [...(fac ?? "").matchAll(/^### (FAC-\d+) (.+)$/gm)].map((m) => ({ id: m[1], title: m[2].trim() })),
  };
}

async function architecture(repo, factory, verificationSection) {
  let maker = null, checker = null, blocking = null;
  try {
    const agents = await import(pathToFileURL(join(repo, "factory/agents.mjs")).href);
    maker = { tools: agents.MAKER_TOOLS, args: agents.claudeArgs() };
    checker = { args: agents.codexReviewArgs({ workspace: "<review workspace>", schema: "<schema.json>", output: "<review.json>" }) };
  } catch (e) { maker = { error: e.message }; }
  try {
    const review = await import(pathToFileURL(join(repo, "factory/review.mjs")).href);
    blocking = [...review.BLOCKING];
  } catch { /* shown as not recorded */ }
  const release = readJson(repo, `${RELEASE_DIR}/final/${readJson(repo, `${RELEASE_DIR}/release.json`)?.releaseCommit}/verification.json`);
  const pre = verificationSection?.preflight;
  return {
    source: "factory/agents.mjs, factory/review.mjs, factory/lib.mjs, docs/qa/preflight.json, release verification",
    maker, checker: { ...checker, blockingSeverities: blocking },
    versions: pre?.versions ?? null,
    limits: { maxAttempts: factory?.maxAttempts ?? null, timeoutsMs: factory?.timeoutsMs ?? null },
    sandbox: factory?.sandbox ? { sdkImage: factory.sandbox.sdkImage, runtimeImage: factory.sandbox.runtimeImage, user: factory.sandbox.user } : null,
    caseCommand: release?.caseCommand ?? null,
    protectedPaths: factory?.protectedPaths ?? null,
    preflight: pre ? { passed: pre.passed, at: pre.at, checks: pre.checks.length, checksPassed: pre.checks.filter((c) => c.passed).length } : null,
    reviewerProbes: (verificationSection?.reviewerPermissionProbes ?? []).map((p) => ({ name: p.name, verdict: p.verdict ?? null, violations: p.violations ?? null })),
  };
}

const stage = (s) => ({ id: s.id, name: s.name, status: s.status, detail: s.detail, durationMs: s.durationMs ?? null });

function timeline(runs, tags) {
  return runs.filter((r) => r.state === "finished" && r.outcome === "ACCEPTED").sort((a, b) => a.runId.localeCompare(b.runId)).map((r) => {
    const a = r.attempts.at(-1);
    const v = a?.evidence?.verification;
    return {
      runId: r.runId, slice: r.slice, baseline: r.baseline, candidate: r.candidate, tag: tags.find((t) => t.commit === r.candidate)?.name ?? null,
      startedAt: r.startedAt, finishedAt: r.finishedAt, durationMs: r.durationMs, attemptsUsed: r.attempts.length, maxAttempts: r.maxAttempts,
      outcome: r.outcome, stopCondition: r.stopCondition?.text ?? null,
      stages: (a?.pipeline ?? []).map(stage),
      acceptance: ratio(v?.summary), unitTests: a?.evidence?.unitTests ? { passed: a.evidence.unitTests.total - a.evidence.unitTests.failed, total: a.evidence.unitTests.total } : null,
      review: a?.evidence?.review ? { status: a.evidence.review.status, findings: a.evidence.review.findings.length, blocking: a.evidence.review.blocking } : null,
      evidence: `evidence/runs/${r.runId}.json`,
    };
  });
}

function experiment(experiments) {
  const e = experiments.find((x) => !x.missing);
  if (!e) return null;
  const side = (s) => ({
    candidate: s.candidate, subject: s.commit?.subject ?? null, verdict: s.verification?.verdict ?? null,
    passed: s.verification?.summary?.passed ?? null, total: s.verification?.summary?.total ?? null,
    exitCode: s.exitCode, durationMs: s.durationMs, startedAt: s.startedAt, command: s.command,
    cases: (s.verification?.cases ?? []).map((c) => ({ id: c.id, passed: c.passed })),
  });
  return {
    name: e.name, title: e.title, baseline: e.baseline, defectBranch: e.defectBranch, suite: e.acceptanceSuite, conclusion: e.conclusion,
    failedCases: e.failedCases, casesWithRemainder: e.casesWithRemainder, checks: e.checks,
    defective: side(e.defective), accepted: side(e.accepted), evidence: `evidence/experiments/${e.name}/`,
  };
}

function evolution(repo) {
  const r = readJson(repo, `${RELEASE_DIR}/release.json`);
  if (!r) return null;
  const num = (s) => { const m = /^(\d+)\/(\d+)$/.exec(s ?? ""); return m ? { passed: Number(m[1]), total: Number(m[2]) } : null; };
  return {
    release: r.release, releaseCommit: r.releaseCommit, verifierBaseline: r.verifierBaseline,
    slices: (r.slices ?? []).map((s) => ({ slice: s.slice, label: s.release ?? s.tag ?? null, baseline: s.baseline, candidate: s.candidate, run: s.run, attempts: s.attempts,
      acceptance: num(s.acceptance), unitTests: num(s.unitTests), review: s.review })),
    regression: (r.regression ?? []).map((g) => ({ target: g.target, command: g.acceptance?.command ?? null, verdict: g.acceptance?.verdict ?? null,
      passed: g.acceptance?.passed ?? null, expected: g.acceptance?.expected ?? null, durationMs: g.acceptance?.durationMs ?? null, unit: g.unitTests ? { total: g.unitTests.total, failed: g.unitTests.failed } : null })),
    compatibility: r.compatibility ?? null, noTestsRemovedOrWeakened: r.noTestsRemovedOrWeakened ?? null, specification: r.specification ?? null,
    evidence: `${RELEASE_DIR}/release.json`,
  };
}

function failures(repo, runs) {
  const prime = readJson(repo, "evidence/baselines/WB1prime-94668d7/readiness.json");
  return {
    runs: runs.filter((r) => r.state === "finished" && r.outcome !== "ACCEPTED").sort((a, b) => a.runId.localeCompare(b.runId)).map((r) => ({
      runId: r.runId, slice: r.slice, baseline: r.baseline, startedAt: r.startedAt, durationMs: r.durationMs, outcome: r.outcome,
      stopCondition: r.stopCondition, branch: r.branch,
      attempts: r.attempts.map((a) => {
        const v = a.evidence?.verification, rv = a.evidence?.review, u = a.evidence?.unitTests;
        const bySeverity = {};
        for (const f of rv?.findings ?? []) bySeverity[f.severity] = (bySeverity[f.severity] ?? 0) + 1;
        return {
          attempt: a.attempt, candidate: a.candidate, result: a.result, makerMs: a.agent?.durationMs ?? null,
          acceptance: ratio(v?.summary), console: ratio(v?.summary?.console), web: ratio(v?.summary?.web),
          unitTests: u ? { passed: u.total - u.failed, total: u.total } : null,
          review: rv ? { status: rv.status, blocking: rv.blocking, bySeverity } : a.review ? { status: a.review.status ?? "not reached", blocking: a.review.blocking ?? null, bySeverity: {} } : null,
          blockingFindings: (rv?.findings ?? []).filter((f) => f.severity === "critical" || f.severity === "high").map((f) => ({ severity: f.severity, category: f.category, location: f.location, description: f.description })),
          stages: a.pipeline.map(stage),
        };
      }),
    })),
    regressionDemonstration: prime ? { baseline: prime.baseline, gates: (prime.gates ?? []).filter((g) => /--candidate (2c4d3d5|670e19d)/.test(g.command)).map((g) => ({ command: g.command, result: g.result, interpretation: g.interpretation ?? null })) } : null,
    deferral: existsSync(join(repo, "docs/web-ui-deferred.md")) ? "docs/web-ui-deferred.md" : null,
  };
}

function product(repo) {
  const release = readJson(repo, `${RELEASE_DIR}/release.json`);
  if (!release) return { missing: `${RELEASE_DIR}/release.json` };
  const file = `${RELEASE_DIR}/final/${release.releaseCommit}/verification.json`;
  const v = readJson(repo, file);
  const c = v?.cases?.find((x) => x.id === PRODUCT_CASE);
  const baseline = v?.baseline;
  // The input is the approved case as stored in the verifier's baseline commit, the commit the verifier ran it from.
  const suite = baseline ? git(repo, ["show", `${baseline}:acceptance/cases.json`]) : null;
  let input = null;
  try { const def = JSON.parse(suite).cases.find((x) => x.id === PRODUCT_CASE); input = typeof def?.input === "string" ? def.input : JSON.stringify(def?.input); } catch { /* reported below */ }
  if (!c || !input) return { missing: `${PRODUCT_CASE} in ${file} or in ${baseline ?? "?"}:acceptance/cases.json` };
  let output = null, checks = null;
  try {
    output = JSON.parse(c.stdout);
    const parsedInput = JSON.parse(input);
    const balances = new Map(output.participants.map((p) => [p.id, p.balance]));
    for (const s of output.settlements ?? []) { balances.set(s.from, balances.get(s.from) + s.amount); balances.set(s.to, balances.get(s.to) - s.amount); }
    checks = {
      inputHasWeightedSplit: parsedInput.expenses.some((e) => e.split?.type === "weighted"),
      inputHasEqualSplit: parsedInput.expenses.some((e) => e.split?.type === "equal"),
      inputRequestsSettlement: parsedInput.settle === true,
      sharesAddUpToTotal: output.participants.reduce((n, p) => n + p.share, 0) === output.total,
      balancesSumToZero: output.participants.reduce((n, p) => n + p.balance, 0) === 0,
      settlementsClearEveryBalance: [...balances.values()].every((b) => b === 0),
    };
  } catch { /* output not JSON: shown as text only */ }
  return {
    caseId: PRODUCT_CASE, requirements: c.requirements, passed: c.passed, exitCode: c.exitCode, durationMs: c.durationMs,
    input, recordedOutput: c.stdout, recordedError: c.stderr, output, checks,
    candidate: v.candidate, baseline, verdict: v.verdict, summary: ratio(v.summary), caseCommand: v.caseCommand ?? null,
    regressionCommand: (release.regression ?? []).find((g) => g.target?.includes(release.releaseCommit))?.acceptance?.command ?? null,
    tag: "v2.0.0", evidence: file, inputSource: `${baseline}:acceptance/cases.json`,
  };
}

export async function presentationData({ repo, runs, experiments, factory, verification, tags }) {
  const exp = experiment(experiments);
  return {
    note: "Recorded evidence from the repository. The presentation replays past executions; it never starts a run.",
    intro: intro(repo),
    architecture: await architecture(repo, factory, verification),
    timeline: timeline(runs, tags),
    experiment: exp,
    evolution: evolution(repo),
    failures: failures(repo, runs),
    product: product(repo),
  };
}
