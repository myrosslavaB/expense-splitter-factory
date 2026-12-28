// Tests for the read-only factory dashboard:  node --test dashboard/
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { DEFAULT_REPO, buildEvidence, makeScrubber } from "./export.mjs";
import { createDashboardServer } from "./serve.mjs";

const keysDeep = (v, out = new Set()) => {
  if (Array.isArray(v)) v.forEach((x) => keysDeep(x, out));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { out.add(k); keysDeep(x, out); }
  return out;
};

test("exports the repository's real run evidence without changing numbers", async () => {
  const d = await buildEvidence({ repo: DEFAULT_REPO });
  const records = readdirSync(join(DEFAULT_REPO, "evidence/runs")).filter((f) => f.endsWith(".json"));
  assert.equal(d.runs.filter((r) => r.state === "finished").length, records.length);
  for (const r of d.runs.filter((x) => x.state === "finished")) {
    const rec = JSON.parse(readFileSync(join(DEFAULT_REPO, "evidence/runs", `${r.runId}.json`), "utf8"));
    assert.equal(r.outcome, rec.outcome);
    assert.equal(r.durationMs, rec.durationMs ?? null);
    assert.equal(r.attempts.length, rec.attempts.length);
    for (const a of r.attempts.filter((x) => x.evidence?.verification)) {
      const v = JSON.parse(readFileSync(join(DEFAULT_REPO, "evidence", a.candidate, "verification.json"), "utf8"));
      assert.deepEqual(a.evidence.verification.summary, v.summary);
      assert.equal(a.evidence.verification.cases.filter((c) => c.passed).length, v.cases.filter((c) => c.passed).length);
    }
  }
  const keys = keysDeep(d);
  for (const k of ["stdout", "stderr", "log", "prompt"]) assert.ok(!keys.has(k), `exported data must not contain ${k}`);
});

test("accepted and rejected runs are counted from the run records", async () => {
  const d = await buildEvidence({ repo: DEFAULT_REPO });
  const records = readdirSync(join(DEFAULT_REPO, "evidence/runs")).filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(join(DEFAULT_REPO, "evidence/runs", f), "utf8")));
  const s = d.runSummary;
  assert.equal(s.runs, records.length);
  assert.equal(s.accepted, records.filter((r) => r.outcome === "ACCEPTED").length);
  assert.equal(s.rejected, records.filter((r) => r.outcome !== "ACCEPTED").length);
  assert.equal(s.attempts, records.reduce((n, r) => n + r.attempts.length, 0));
  assert.ok(s.rejected > 0, "rejected runs must be shown, not hidden");
  for (const r of d.runs.filter((x) => x.state === "finished")) {
    assert.equal(r.stopCondition.outcome, r.outcome);
    assert.equal(r.stopCondition.attemptsUsed, r.attempts.length);
    if (r.outcome === "ATTEMPTS_EXHAUSTED") assert.equal(r.stopCondition.attemptsFailed, r.maxAttempts);
  }
});

test("presentation data is taken from the recorded evidence", async () => {
  const d = await buildEvidence({ repo: DEFAULT_REPO });
  const P = d.presentation;
  const records = readdirSync(join(DEFAULT_REPO, "evidence/runs")).filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(join(DEFAULT_REPO, "evidence/runs", f), "utf8")));
  assert.equal(P.timeline.length, records.filter((r) => r.outcome === "ACCEPTED").length);
  assert.equal(P.failures.runs.length, records.filter((r) => r.outcome !== "ACCEPTED").length);
  for (const t of P.timeline) {
    const rec = records.find((r) => r.runId === t.runId);
    assert.equal(t.durationMs, rec.durationMs);
    assert.equal(t.candidate, rec.candidate);
    assert.equal(t.stages.find((s) => s.id === "maker").durationMs, rec.attempts.at(-1).agent.durationMs);
    assert.equal(t.stages.find((s) => s.id === "review").durationMs, null, "review time is not recorded and must not be invented");
  }
  for (const f of P.failures.runs) {
    const rec = records.find((r) => r.runId === f.runId);
    assert.equal(f.attempts.length, rec.attempts.length);
    assert.deepEqual(f.attempts.map((a) => a.result), rec.attempts.map((a) => a.result));
  }
  const attribution = JSON.parse(readFileSync(join(DEFAULT_REPO, "evidence/experiments/v1-rounding-defect/attribution.json"), "utf8"));
  assert.equal(P.experiment.defective.candidate, attribution.defectiveCandidate);
  assert.equal(P.experiment.accepted.candidate, attribution.acceptedCandidate);
  assert.deepEqual(P.experiment.failedCases, attribution.failedCases);
  const release = JSON.parse(readFileSync(join(DEFAULT_REPO, "evidence/release/v2.0.0/release.json"), "utf8"));
  const v = JSON.parse(readFileSync(join(DEFAULT_REPO, "evidence/release/v2.0.0/final", release.releaseCommit, "verification.json"), "utf8"));
  const c = v.cases.find((x) => x.id === P.product.caseId);
  assert.equal(P.product.recordedOutput, c.stdout, "the product screen shows the recorded output unchanged");
  assert.equal(P.product.passed, true);
  assert.equal(P.product.candidate, release.releaseCommit);
  assert.ok(Object.values(P.product.checks).every(Boolean));
});

test("review stage duration is reported as not recorded, never estimated", async () => {
  const d = await buildEvidence({ repo: DEFAULT_REPO });
  for (const r of d.runs) for (const a of r.attempts) {
    const review = a.pipeline.find((s) => s.id === "review");
    if (review && !a.evidence?.review?.durationMs) assert.equal(review.durationMs, null);
  }
});

test("scrubber removes the home directory, user name and email addresses", () => {
  const scrub = makeScrubber({ home: "C:\\Users\\jane.doe", user: "jane.doe" });
  const out = scrub({ a: "C:\\Users\\jane.doe\\x", b: "C:\\\\Users\\\\jane.doe\\\\y", c: "/c/Users/jane.doe/z", d: "by jane.doe", e: "mail jane@example.com", n: 5 });
  assert.deepEqual(out, { a: "%USERPROFILE%\\x", b: "%USERPROFILE%\\\\y", c: "%USERPROFILE%/z", d: "by <user>", e: "mail <email>", n: 5 });
});

let fixture;
before(() => {
  fixture = mkdtempSync(join(tmpdir(), "dashboard-fixture-"));
  const g = (...args) => spawnSync("git", args, { cwd: fixture, encoding: "utf8" });
  g("init", "-q", "-b", "main");
  mkdirSync(join(fixture, "evidence/runs/2030-01-01T00-00-00-000Z"), { recursive: true });
  writeFileSync(join(fixture, "evidence/runs/2030-01-01T00-00-00-000Z/attempt-1.log"), "{}");
  const sha = "a".repeat(40);
  writeFileSync(join(fixture, "evidence/runs/2029-01-01T00-00-00-000Z.json"), JSON.stringify({
    runId: "2029-01-01T00-00-00-000Z", baseline: "b".repeat(40), maxAttempts: 3, outcome: "ACCEPTED", candidate: sha,
    attempts: [{ attempt: 1, agent: { exitCode: 0, timedOut: false, durationMs: 10 }, candidate: sha, result: "ACCEPTED", unitTests: { passed: true, total: 1, failed: 0 }, review: { status: "APPROVED", blocking: 0 } }],
  }));
});
after(() => rmSync(fixture, { recursive: true, force: true }));

test("missing and in-progress evidence is reported explicitly", async () => {
  const d = await buildEvidence({ repo: fixture });
  const finished = d.runs.find((r) => r.state === "finished");
  const stages = Object.fromEntries(finished.attempts[0].pipeline.map((s) => [s.id, s]));
  assert.equal(stages.maker.status, "pass");
  assert.equal(stages.build.status, "missing");
  assert.equal(stages.acceptance.status, "missing");
  assert.match(stages.unit.detail, /evidence file missing/);
  assert.match(stages.review.detail, /evidence file missing/);
  assert.ok(finished.attempts[0].evidence.missing.length >= 3);
  const running = d.runs.find((r) => r.state === "in-progress-or-interrupted");
  assert.equal(running.attemptLogs, 1);
  assert.equal(running.outcome, null);
  assert.deepEqual(d.capabilities.missing, ["docs/mvp-capability-plan.md"]);
  assert.equal(d.verification.preflight, null);
  assert.deepEqual(d.experiments, []);
  assert.deepEqual({ runs: d.runSummary.runs, accepted: d.runSummary.accepted, rejected: d.runSummary.rejected, unfinished: d.runSummary.unfinished }, { runs: 1, accepted: 1, rejected: 0, unfinished: 1 });
});

test("server is read-only and serves only its public files", async () => {
  const server = createDashboardServer({ build: async () => ({ ok: true }) });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const demo = await fetch(`${base}/demo.html`);
    assert.equal(demo.status, 200);
    assert.match(demo.headers.get("content-security-policy"), /script-src 'self'/);
    assert.match(await (await fetch(`${base}/`)).text(), /href="demo.html"/);
    const home = await fetch(`${base}/`);
    assert.equal(home.status, 200);
    assert.match(home.headers.get("content-security-policy"), /default-src 'self'/);
    assert.deepEqual(await (await fetch(`${base}/api/evidence`)).json(), { ok: true });
    for (const method of ["POST", "PUT", "DELETE", "PATCH"]) assert.equal((await fetch(`${base}/api/evidence`, { method })).status, 405);
    for (const p of ["/..%2f..%2fpackage.json", "/../factory/run.mjs", "/%2e%2e/evidence/SANITIZATION.json", "/export.mjs", "/api/run"]) {
      assert.equal((await fetch(`${base}${p}`)).status, 404, p);
    }
  } finally { server.close(); }
});

test("a publication SHA map translates git lookups and keeps the recorded SHAs", async () => {
  const { loadShaMap } = await import("./sha-map.mjs");
  const dir = mkdtempSync(join(tmpdir(), "dashboard-shamap-"));
  try {
    assert.equal(loadShaMap(dir).arg("abc1234:x"), "abc1234:x");
    const g = (...args) => spawnSync("git", args, { cwd: dir, encoding: "utf8" });
    g("init", "-q"); g("-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "--allow-empty", "-m", "published");
    const rec = "1".repeat(40), pub = g("rev-parse", "HEAD").stdout.trim();
    mkdirSync(join(dir, "docs/publication"), { recursive: true });
    // A map whose published commits are absent (the original repository) is not applied.
    writeFileSync(join(dir, "docs/publication/sha-map.json"), JSON.stringify({ commits: [{ recorded: rec, published: "2".repeat(40) }] }));
    assert.equal(loadShaMap(dir).size, 0);
    writeFileSync(join(dir, "docs/publication/sha-map.json"), JSON.stringify({ commits: [{ recorded: rec, published: pub }] }));
    const m = loadShaMap(dir);
    assert.equal(m.arg("1111111:acceptance/cases.json"), `${pub}:acceptance/cases.json`);
    assert.equal(m.arg("--format=%H"), "--format=%H");
    assert.equal(m.arg("v2.0.0:docs/requirements.md"), "v2.0.0:docs/requirements.md");
    assert.equal(m.output(`tag\0${pub}`), `tag\0${rec}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
