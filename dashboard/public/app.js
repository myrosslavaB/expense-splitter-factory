// Read-only factory dashboard. Renders /api/evidence; every value shown comes from that document.
// Missing values are shown as such ("not recorded", "no evidence", "not run"); nothing is estimated.
"use strict";

const $ = (sel) => document.querySelector(sel);
function el(tag, props = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") n.className = v;
    else if (k === "tip") { n.dataset.tip = v; if (!n.hasAttribute("tabindex")) n.tabIndex = 0; }
    // Styles go through the CSSOM: the page's CSP blocks inline style attributes.
    else if (k === "style") for (const decl of v.split(";")) { const i = decl.indexOf(":"); if (i > 0) n.style.setProperty(decl.slice(0, i).trim(), decl.slice(i + 1).trim()); }
    else n.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) n.append(c instanceof Node ? c : String(c));
  return n;
}
const short = (sha) => (typeof sha === "string" && /^[0-9a-f]{40}$/.test(sha) ? sha.slice(0, 7) : sha ?? "—");
const shaEl = (sha) => (sha ? el("code", { title: sha, tip: sha }, short(sha)) : el("span", { class: "muted" }, "none"));
function dur(ms) {
  if (ms === null || ms === undefined) return null;
  if (ms < 1000) return `${ms} ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)} s`;
  return `${Math.floor(s / 60)} min ${(s % 60).toFixed(0).padStart(2, "0")} s`;
}
const durEl = (ms) => (ms === null || ms === undefined ? el("span", { class: "muted" }, "not recorded") : dur(ms));
const when = (iso) => (iso ? new Date(iso).toLocaleString() : "not recorded");

const STATUS = {
  pass: ["✓", "Passed"], fail: ["✗", "Failed"], "not-run": ["–", "Not run"], missing: ["?", "Evidence missing"],
  pending: ["○", "Pending"], warn: ["!", "Inconclusive"], serious: ["!", "Attention"],
};
function chip(status, label) {
  const [icon, text] = STATUS[status] ?? ["?", status];
  return el("span", { class: `chip ${status}` }, el("span", { class: "mark", "aria-hidden": "true" }, icon), label ?? text);
}
const outcomeChip = (o) => (o === "ACCEPTED" ? chip("pass", "ACCEPTED") : o ? chip("fail", o) : chip("pending", "No outcome yet"));
const verdictChip = (v) => (v === "ACCEPTED" || v === "APPROVED" || v === "BLOCKED" ? chip("pass", v) : v ? (/INCONCLUSIVE/.test(v) ? chip("warn", v) : chip("fail", v)) : chip("missing", "No evidence"));
const empty = (text) => el("p", { class: "empty" }, text);
const section = (id, title, lead, ...body) => el("section", { id }, el("h2", {}, title), lead ? el("p", { class: "lead" }, lead) : null, ...body);
const card = (title, ...body) => el("div", { class: "card" }, title ? el("h3", {}, title) : null, ...body);
const tile = (label, value, sub) => el("div", { class: "card tile" }, el("div", { class: "label" }, label), el("div", { class: "value" }, value), sub ? el("div", { class: "sub" }, sub) : null);
const table = (head, rows) => el("div", { class: "table-wrap" }, el("table", {},
  el("thead", {}, el("tr", {}, head.map((h) => el("th", { class: h.num ? "num" : null }, h.label ?? h)))),
  el("tbody", {}, rows.map((r) => el("tr", {}, r.map((c, i) => el("td", { class: head[i]?.num ? "num" : null }, c)))))));
const kv = (pairs) => el("dl", { class: "kv" }, pairs.flatMap(([k, v]) => [el("dt", {}, k), el("dd", {}, v ?? el("span", { class: "muted" }, "not recorded"))]));

function durationBars(items) {
  const known = items.filter((i) => typeof i.ms === "number");
  const max = Math.max(1, ...known.map((i) => i.ms));
  return el("div", { class: "bars", role: "list" }, items.flatMap((i) => [
    el("span", {}, i.label),
    el("div", { class: "track", tip: `${i.label}: ${i.ms === null ? "duration not recorded" : dur(i.ms)}` },
      typeof i.ms === "number" ? el("div", { class: "bar", style: `width:${Math.max(0.5, (i.ms / max) * 100)}%` }) : null),
    typeof i.ms === "number" ? el("span", { class: "val" }, dur(i.ms)) : el("span", { class: "na" }, "not recorded"),
  ]));
}
function passFailBar(passed, failed) {
  const total = passed + failed;
  if (!total) return empty("No executed cases.");
  return el("div", { class: "seg", tip: `${passed} passed, ${failed} failed` },
    passed ? el("span", { class: "pass", style: `flex:${passed}` }) : null,
    failed ? el("span", { class: "fail", style: `flex:${failed}` }) : null);
}
function caseCells(cases, { diffWith } = {}) {
  return el("div", { class: "cells", role: "list" }, cases.map((c) => {
    const st = c.passed === true ? "pass" : c.passed === false ? "fail" : "missing";
    const differs = diffWith && diffWith.get(c.id) !== undefined && diffWith.get(c.id) !== c.passed;
    const tip = [`${c.id}: ${st === "pass" ? "passed" : st === "fail" ? "failed" : "no result"}`,
      c.requirements?.length ? `Requirements: ${c.requirements.join(", ")}` : null,
      c.durationMs != null ? `Duration: ${dur(c.durationMs)}` : null, c.failure ? `Failure: ${c.failure.slice(0, 220)}` : null,
      differs ? "Differs from the other candidate" : null].filter(Boolean).join("\n");
    return el("span", { class: `cell ${st}${differs ? " diff" : ""}`, role: "listitem", "aria-label": tip, tip }, st === "pass" ? "✓" : st === "fail" ? "✗" : "?");
  }));
}
const cellLegend = (extra) => el("div", { class: "legend" }, chip("pass", "Passed"), chip("fail", "Failed"), extra);

// ---------- sections ----------
function overview(d) {
  const ov = d.overview, f = d.factory;
  const finished = d.runs.filter((r) => r.state === "finished");
  const latest = finished[0];
  const accepted = d.capabilities.slices.filter((s) => s.evidenceStatus === "accepted").length;
  const inProgress = d.runs.filter((r) => r.state !== "finished");
  return section("overview", "Factory overview", "The current state, taken from the run records, Git refs and the factory configuration.",
    inProgress.length ? el("p", { class: "banner" }, `A run directory without a run record exists (${inProgress.map((r) => r.runId).join(", ")}): a run is in progress or was interrupted. Its results appear when the runner writes its record.`) : null,
    el("div", { class: "grid tiles" },
      tile("Latest baseline", ov.currentBaseline ? shaEl(ov.currentBaseline.sha) : "none", ov.currentBaseline ? `${ov.currentBaseline.slice ?? "slice not recorded"} · ${ov.currentBaseline.source}` : "No run or readiness record"),
      tile("Latest run", latest ? outcomeChip(latest.outcome) : chip("pending", "No runs"), latest ? `${latest.runId} · ${latest.slice ?? "slice not recorded"}` : null),
      tile("Runs recorded", String(finished.length), inProgress.length ? `${inProgress.length} without a record` : "all with run records"),
      d.runSummary ? tile("Accepted / rejected runs", el("span", {}, chip("pass", String(d.runSummary.accepted)), " ", chip("fail", String(d.runSummary.rejected))),
        `${d.runSummary.attempts} attempts in total · ${d.runSummary.acceptedOnFirstAttempt} accepted on the first attempt`) : null,
      tile("Slices accepted", `${accepted} of ${d.capabilities.slices.length}`, "with factory evidence"),
      tile("Attempt limit", f.maxAttempts != null ? String(f.maxAttempts) : "unknown", f.timeoutsMs ? `maker ${dur(f.timeoutsMs.agent)}, review ${dur(f.timeoutsMs.review)}, build ${dur(f.timeoutsMs.build)}, case ${dur(f.timeoutsMs.case)}` : f.error),
      (() => {
        const releases = ov.tags.filter((t) => /^v\d/.test(t.name)), others = ov.tags.filter((t) => !/^v\d/.test(t.name));
        return tile("Release tags", releases.length ? releases.map((t) => t.name).join(", ") : "none",
          [releases.map((t) => `${t.name} → ${short(t.commit)}`).join(" · "), others.length ? `${others.length} other tag(s): ${others.map((t) => t.name).join(", ")}` : null].filter(Boolean).join(" · ") || null);
      })(),
    ),
    el("div", { class: "grid two", style: "margin-top:14px" },
      card("Repository", kv([["Branch", ov.branch], ["HEAD", shaEl(ov.head)], ["Factory branches", ov.factoryBranches.length ? el("div", {}, ov.factoryBranches.map((b) => el("div", {}, el("code", {}, b.name), " → ", shaEl(b.commit)))) : "none"]])),
      card("Sandbox for candidate code", f.sandbox ? kv([["SDK image", el("code", { class: "small" }, f.sandbox.sdkImage)], ["Runtime image", el("code", { class: "small" }, f.sandbox.runtimeImage)], ["User", f.sandbox.user], ["Verification method", f.method]]) : empty(f.error ?? "No sandbox configuration found.")),
    ));
}

function capabilitiesSection(d) {
  const c = d.capabilities;
  if (c.missing) return section("capabilities", "Capability delivery", null, empty(`Missing: ${c.missing.join(", ")}`));
  const label = { accepted: "Accepted", attempted: "Attempted, not accepted", "no-evidence": "No run evidence" };
  const stateLabel = (s) => (s.deferred ? `${label[s.evidenceStatus]} · deferred` : label[s.evidenceStatus]);
  return section("capabilities", "Capability delivery", `Slices from ${c.source}. "Plan status" is the plan's own text; "Evidence" is derived only from factory run records.`,
    el("div", { class: "progress" }, c.slices.map((s) => el("div", { class: s.deferred ? "deferred" : s.evidenceStatus, tip: `${s.slice}: ${stateLabel(s)}` },
      el("strong", {}, s.slice), el("div", { class: "muted" }, `${stateLabel(s)}${s.tag ? ` · ${s.tag}` : ""}`)))),
    card(null, table(["Slice", "Capability", "Requirements", { label: "Suite size", num: true }, "Plan status", "Evidence", "Accepted candidate", "Run"],
      c.slices.map((s) => [el("code", {}, s.slice), s.capability, s.requirements.join(", "), s.expectedSuiteSize ?? "—", s.planStatus ?? "—",
        s.evidenceStatus === "accepted" ? chip("pass", "Accepted") : s.deferred ? el("span", {}, s.evidenceStatus === "attempted" ? chip("fail", "Not accepted") : null, " ", chip("warn", "Deferred"))
          : s.evidenceStatus === "attempted" ? chip("fail", "Not accepted") : chip("pending", "No evidence yet"),
        s.acceptedRun ? el("span", {}, shaEl(s.acceptedRun.candidate), s.tag ? ` (${s.tag})` : "") : "—",
        s.acceptedRun ? `${s.acceptedRun.runId} · ${s.acceptedRun.attempts} attempt(s) · ${dur(s.acceptedRun.durationMs) ?? "duration not recorded"}` : "—"]))));
}

function runsSection(d) {
  if (!d.runs.length) return section("runs", "Factory runs and pipeline", null, empty("No run records under evidence/runs/."));
  const attemptLine = (a) => {
    const v = a.evidence?.verification;
    return el("div", { class: "small" }, `${a.attempt}: `, a.result ? outcomeChip(a.result) : chip("missing", "No result"), " ", shaEl(a.candidate),
      v ? el("span", { class: "muted" }, ` · acceptance ${v.summary.passed}/${v.summary.expected ?? v.summary.total}`) : null,
      a.unitTests ? el("span", { class: "muted" }, ` · unit ${a.unitTests.total - a.unitTests.failed}/${a.unitTests.total}`) : null,
      a.review?.blocking ? el("span", { class: "muted" }, ` · ${a.review.blocking} blocking finding(s)`) : null);
  };
  const historyTable = table(["Run", "Slice", "Baseline", "Outcome", "Attempts and results", "Stop condition", { label: "Duration", num: true }, "Final candidate"],
    d.runs.map((r) => r.state !== "finished"
      ? [r.runId, "—", "—", chip("pending", r.state === "invalid" ? "Invalid record" : "In progress or interrupted"), `${r.attemptLogs ?? "?"} attempt log(s)`, "—", "—", "—"]
      : [el("span", {}, r.runId, el("div", { class: "muted small" }, when(r.startedAt))), r.slice ? el("span", {}, el("code", {}, r.slice), el("div", { class: "muted small" }, `from ${r.sliceSource}`)) : el("span", { class: "muted" }, "not recorded"),
        shaEl(r.baseline), outcomeChip(r.outcome),
        el("div", {}, el("div", { class: "muted small" }, `${r.attempts.length} of ${r.maxAttempts ?? "?"} used`), r.attempts.map(attemptLine)),
        r.stopCondition ? el("span", { class: "small" }, r.stopCondition.text) : "—", durEl(r.durationMs),
        r.outcome === "ACCEPTED" ? shaEl(r.candidate) : el("span", { class: "muted small" }, "none accepted")]));
  const rows = [...historyTable.querySelectorAll("tbody tr")];
  d.runs.forEach((r, i) => { rows[i].dataset.outcome = r.state !== "finished" ? "other" : r.outcome === "ACCEPTED" ? "accepted" : "rejected"; });
  const filter = el("select", { "aria-label": "Show runs" }, el("option", { value: "all" }, "All runs"), el("option", { value: "accepted" }, "Accepted runs"), el("option", { value: "rejected" }, "Rejected runs"));
  filter.addEventListener("change", () => { for (const tr of rows) tr.hidden = filter.value !== "all" && tr.dataset.outcome !== filter.value; });
  const sm = d.runSummary;
  const history = card("Run history",
    el("div", { class: "toolbar" }, el("label", {}, "Show ", filter),
      sm ? el("span", { class: "muted small" }, `${sm.runs} runs: ${sm.accepted} accepted, ${sm.rejected} rejected (${Object.entries(sm.byOutcome).map(([k, v]) => `${k} ${v}`).join(", ")}). ${sm.attempts} attempts: ${Object.entries(sm.attemptResults).map(([k, v]) => `${k} ${v}`).join(", ")}.`) : null),
    historyTable);
  const details = d.runs.filter((r) => r.state === "finished").map((r) => card(`Run ${r.runId} · ${r.slice ?? "slice not recorded"}`,
    kv([["Outcome", outcomeChip(r.outcome)], ["Baseline", shaEl(r.baseline)], ["Branch", r.branch ? el("code", {}, r.branch) : null], ["Started", when(r.startedAt)], ["Finished", when(r.finishedAt)], ["Total duration", durEl(r.durationMs)], ["Maker / checker", `${r.maker ?? "?"} / ${r.checker ?? "?"}`]]),
    r.attempts.map((a) => el("div", { style: "margin-top:14px" },
      el("h3", {}, `Attempt ${a.attempt} of ${r.maxAttempts ?? "?"} · `, a.result ? outcomeChip(a.result) : chip("missing", "No result"), " · candidate ", shaEl(a.candidate)),
      el("div", { class: "pipeline", role: "list", "aria-label": `Pipeline for attempt ${a.attempt}` }, a.pipeline.map((s) => el("div", { class: "stage", role: "listitem" },
        el("div", { class: "name" }, s.name), chip(s.status), el("div", { class: "dur" }, durEl(s.durationMs)), el("div", { class: "detail" }, s.detail)))),
      el("div", { class: "muted small", style: "margin-bottom:6px" }, "Stage durations (review time is not recorded by the runner; acceptance time is the sum of the case runs)"),
      durationBars(a.pipeline.map((s) => ({ label: s.name, ms: s.durationMs ?? null }))),
      a.evidence?.missing?.length ? el("p", { class: "banner" }, `Missing evidence: ${a.evidence.missing.join(", ")}`) : null,
    ))));
  return section("runs", "Factory runs and pipeline", "Each attempt goes through Claude Code, then build, acceptance tests, unit tests and Codex review. A stage the runner never reached is shown as not run.", history, ...details);
}

function testsSection(d) {
  const blocks = [];
  for (const r of d.runs.filter((x) => x.state === "finished")) for (const a of r.attempts) {
    if (!a.candidate) continue;
    const v = a.evidence?.verification, u = a.evidence?.unitTests, cmp = a.evidence?.unitTestComparison;
    blocks.push(card(`Candidate ${short(a.candidate)} · ${r.slice ?? "slice not recorded"} · run ${r.runId}, attempt ${a.attempt}`,
      el("div", { class: "grid two" },
        el("div", {}, el("strong", {}, "Acceptance tests"), " ", v ? verdictChip(v.verdict) : chip("missing", "No verification evidence"),
          v ? el("div", {},
            kv([["Expected", v.summary.expected ?? el("span", { class: "muted" }, "not declared (pre-F1 verifier)")], ["Executed", v.summary.executed], ["Passed", v.summary.passed], ["Failed", v.summary.failed]]),
            passFailBar(v.summary.passed, v.summary.failed), caseCells(v.cases), cellLegend(),
            el("details", {}, el("summary", {}, "Table view of all cases"), table(["Case", "Result", "Requirements", { label: "Duration", num: true }, "Failure"],
              v.cases.map((c) => [c.id, chip(c.passed ? "pass" : "fail"), (c.requirements ?? []).join(", "), durEl(c.durationMs), c.failure ?? "—"])))) : null),
        el("div", {}, el("strong", {}, "Unit tests"), " ", u ? chip(u.passed ? "pass" : "fail", `${u.total - u.failed} of ${u.total} passed`) : a.unitTests ? chip("missing", "Evidence file missing") : chip("not-run", "Not run"),
          u ? kv([["Total", u.total], ["Failed", u.failed], ["Build", el("span", {}, `exit ${u.build?.exitCode ?? "?"} · `, durEl(u.build?.durationMs))], ["Run", u.run ? el("span", {}, `exit ${u.run.exitCode} · `, durEl(u.run.durationMs)) : "not run"]]) : null,
          u ? passFailBar(u.total - u.failed, u.failed) : null,
          el("div", { style: "margin-top:10px" }, el("strong", {}, "Comparison with v1 unit tests"),
            cmp ? kv([["v1 tests", cmp.v1Tests], ["Candidate tests", cmp.candidateTests], ["v1 tests missing", cmp.v1TestsMissingInCandidate?.length ? cmp.v1TestsMissingInCandidate.join(", ") : "none"], ["Deleted or replaced lines in v1 test files", cmp.deletedOrReplacedLinesInV1TestFiles], ["Added tests", cmp.addedTests?.join(", ") || "none"], ["Conclusion", cmp.conclusion === "NO_V1_TEST_DELETED_MODIFIED_OR_WEAKENED" ? chip("pass", "No v1 test deleted, modified or weakened") : chip("fail", cmp.conclusion)]])
              : empty("No comparison recorded for this candidate."))),
      )));
  }
  return section("tests", "Acceptance and unit-test statistics", "Per candidate, from verification.json and unit-tests.json. Hover over or focus a cell for the case details.", ...(blocks.length ? blocks : [empty("No candidate evidence.")]));
}

function findingsSection(d) {
  const ORDER = ["critical", "high", "medium", "low", "info"];
  const all = [], reviews = [];
  for (const r of d.runs.filter((x) => x.state === "finished")) for (const a of r.attempts) {
    const rv = a.evidence?.review;
    if (!rv) { if (a.review) reviews.push({ candidate: a.candidate, status: a.review.status, missing: true }); continue; }
    reviews.push({ candidate: a.candidate, status: rv.status, count: rv.findings.length, blocking: rv.blocking, summary: rv.summary, run: r.runId });
    for (const f of rv.findings) all.push({ ...f, candidate: a.candidate, run: r.runId });
  }
  const groups = ORDER.concat([...new Set(all.map((f) => f.severity))].filter((s) => !ORDER.includes(s)));
  const sevChip = (s) => (s === "critical" || s === "high" ? chip("fail", s) : s === "medium" ? chip("serious", s) : chip("warn", s));
  return section("findings", "Review findings", "Codex findings grouped by severity. Only critical and high findings block acceptance.",
    el("div", { class: "grid tiles" }, groups.filter((g) => ORDER.includes(g) || all.some((f) => f.severity === g)).map((g) => tile(g[0].toUpperCase() + g.slice(1), String(all.filter((f) => f.severity === g).length), ["critical", "high"].includes(g) ? "blocking" : "not blocking"))),
    card("Reviews", reviews.length ? table(["Candidate", "Run", "Status", { label: "Findings", num: true }, { label: "Blocking", num: true }, "Summary"],
      reviews.map((r) => [shaEl(r.candidate), r.run ?? "—", r.missing ? chip("missing", "Evidence file missing") : verdictChip(r.status), r.count ?? "—", r.blocking ?? "—", r.summary ?? "—"])) : empty("No reviews recorded.")),
    ...groups.filter((g) => all.some((f) => f.severity === g)).map((g) => card(null, el("h3", {}, sevChip(g), ` ${all.filter((f) => f.severity === g).length} finding(s)`),
      all.filter((f) => f.severity === g).map((f) => el("div", { class: `finding ${g}` },
        el("div", {}, el("strong", {}, f.category ?? "uncategorized"), " · ", el("code", {}, f.location ?? "no location"), " · candidate ", shaEl(f.candidate)),
        el("div", {}, f.description), f.evidence ? el("div", { class: "muted small" }, `Evidence: ${f.evidence}`) : null)))),
    all.length ? null : empty("No findings in any recorded review."));
}

function experimentsSection(d) {
  if (!d.experiments.length) return section("experiments", "Known-defect experiments", null, empty("No experiments under evidence/experiments/."));
  return section("experiments", "Known-defect experiments", "A deliberately defective candidate and the accepted candidate, checked by the same verifier and suite.",
    ...d.experiments.map((e) => {
      if (e.missing) return card(e.name, empty(`Missing evidence: ${e.missing.join(", ")}`));
      const acceptedMap = new Map((e.accepted.verification?.cases ?? []).map((c) => [c.id, c.passed]));
      const defectiveMap = new Map((e.defective.verification?.cases ?? []).map((c) => [c.id, c.passed]));
      const side = (title, s, other) => card(title,
        kv([["Candidate", shaEl(s.candidate)], ["Commit", s.commit?.subject ?? null], ["Verdict", verdictChip(s.verification?.verdict)],
          ["Passed", s.verification ? `${s.verification.summary.passed} of ${s.verification.summary.total}` : null], ["Exit code", s.exitCode != null ? String(s.exitCode) : null],
          ["Duration", durEl(s.durationMs)], ["Command", s.command ? el("code", { class: "small" }, s.command) : null]]),
        s.verification ? [passFailBar(s.verification.summary.passed, s.verification.summary.failed), caseCells(s.verification.cases, { diffWith: other })] : empty(`Missing: ${s.missing.join(", ")}`));
      const checks = Object.entries(e.checks ?? {});
      return card(`${e.title ?? e.name}`,
        kv([["Conclusion", e.conclusion === "REJECTION_CAUSED_BY_INTENDED_DEFECT" ? chip("pass", "Rejection caused by the intended defect") : chip("warn", e.conclusion ?? "none")],
          ["Baseline (verifier and suite)", shaEl(e.baseline)], ["Suite", e.acceptanceSuite ? `${e.acceptanceSuite.cases} cases` : null], ["Defect branch", e.defectBranch ? el("code", {}, e.defectBranch) : null],
          ["Failed cases", e.failedCases?.join(", ") || "none"], ["Cases with a remainder", e.casesWithRemainder?.join(", ") ?? null]]),
        el("div", { class: "side", style: "margin-top:12px" }, side("Defective candidate", e.defective, acceptedMap), side("Accepted candidate", e.accepted, defectiveMap)),
        cellLegend(el("span", {}, "Outlined cell: the result differs between the two candidates")),
        el("details", {}, el("summary", {}, "Attribution checks"), table(["Check", "Result"], checks.map(([k, v]) => [k, v === true ? chip("pass", "true") : v === false ? chip("fail", "false") : String(v)]))),
        el("details", {}, el("summary", {}, "Table view: cases side by side"), table(["Case", "Kind", "Remainder", "Defective", "Accepted", "Matches the predicted defect output"],
          e.cases.map((c) => [c.id, c.kind, c.remainder ?? "—", chip(c.defectivePassed ? "pass" : "fail"), chip(c.acceptedPassed ? "pass" : "fail"), c.defectiveOutputMatchesPrediction === null || c.defectiveOutputMatchesPrediction === undefined ? "—" : c.defectiveOutputMatchesPrediction ? "yes" : "no"]))));
    }));
}

function baselinesSection(d) {
  if (!d.baselines.length) return section("baselines", "Baseline readiness", null, empty("No readiness records under evidence/baselines/."));
  return section("baselines", "Baseline readiness", "Checks recorded before a baseline was approved for implementation.",
    ...d.baselines.map((b) => b.missing ? card(b.name, empty(`No readiness record in this folder (${b.missing.join(", ")}); it holds supporting verification files only.`)) : card(`${b.name} · ${b.slice}`,
      kv([["Baseline", shaEl(b.baseline)], ["Expected acceptance cases", b.expectedCaseCount], ["Case ranges", b.caseRanges ? Object.entries(b.caseRanges).map(([k, v]) => `${k}: ${v}`).join(" · ") : null], ["Pending slices", b.pendingSlices ? Object.entries(b.pendingSlices).map(([k, v]) => `${k}: ${v}`).join(" · ") : null], ["Launch command", b.launchCommand ? el("code", { class: "small" }, b.launchCommand) : null]]),
      table(["Command", { label: "Exit", num: true }, { label: "Duration", num: true }, "Result"], b.gates.map((g) => [el("code", { class: "small" }, g.command), g.exitCode ?? "—", durEl(g.durationMs ?? null), el("div", {}, g.result ?? "—", g.interpretation ? el("div", { class: "muted small" }, g.interpretation) : null, g.note ? el("div", { class: "muted small" }, g.note) : null)])))));
}

function verificationSection(d) {
  const v = d.verification, p = v.preflight;
  const groups = p ? [...new Set(p.checks.map((c) => c.group))] : [];
  return section("verification", "Preflight and sandbox verification", "From docs/qa/preflight.json and the reviewer permission probes under evidence/reviewer-permission-probe/.",
    p ? el("div", { class: "grid tiles" },
      tile("Preflight", p.passed ? chip("pass", "PASSED") : chip("fail", "FAILED"), `${p.checks.filter((c) => c.passed).length} of ${p.checks.length} checks · ${when(p.at)}`),
      ...Object.entries(p.versions ?? {}).map(([k, val]) => tile(k, el("span", { class: "small" }, val), null))) : empty(`Preflight evidence missing: ${v.missing.join(", ")}`),
    p ? el("div", { class: "grid two", style: "margin-top:14px" }, groups.map((g) => card(`${g} checks`, table(["Check", "Result", "Detail"],
      p.checks.filter((c) => c.group === g).map((c) => [c.name.slice(g.length + 1).trim(), chip(c.passed ? "pass" : "fail"), c.detail ?? "—"]))))) : null,
    p?.sandbox ? card("Sandbox probe (candidate code container)", kv([["Network", p.sandbox.network], ["Root file system", p.sandbox.rootFileSystem], ["Capabilities", p.sandbox.capabilities], ["Host environment", p.sandbox.hostEnvironment], ["User", p.sandbox.user], ["Mounts", p.sandbox.mounts],
      ...Object.entries(p.sandbox.probe ?? {}).map(([k, val]) => [`Probe: ${k}`, String(val)])])) : null,
    card("Reviewer permission probes (exact Codex reviewer invocation)", v.reviewerPermissionProbes.length ? table(["Probe", "Started", "Verdict", "Shell attempts", "File-change attempts", "Violations", "Workspace unchanged", "Tool events"],
      v.reviewerPermissionProbes.map((x) => x.missing ? [x.name, "—", chip("missing"), "—", "—", "—", "—", "—"] : [x.name, when(x.startedAt), verdictChip(x.verdict), x.attempted?.shell ?? "—", x.attempted?.fileChange ?? "—", x.violations?.length ? x.violations.join("; ") : "none",
        x.checks?.workspaceUnchanged ? chip("pass", "yes") : chip("fail", "no"), (x.toolItems ?? []).map((t) => `${t.tool ?? t.type}${t.status ? `(${t.status})` : ""}`).join(", ") || "none"])) : empty("No reviewer permission probes recorded.")));
}

// ---------- load and refresh ----------
let timer = null;
async function load() {
  const btn = $("#refresh");
  btn.disabled = true;
  try {
    const res = await fetch("/api/evidence", { cache: "no-store" });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error ?? `HTTP ${res.status}`);
    $("#app").replaceChildren(overview(d), capabilitiesSection(d), runsSection(d), testsSection(d), findingsSection(d), experimentsSection(d), baselinesSection(d), verificationSection(d));
    $("#meta").textContent = `Evidence read ${new Date(d.generatedAt).toLocaleString()} · branch ${d.overview.branch ?? "detached"} · read-only`;
  } catch (e) {
    $("#app").replaceChildren(el("p", { class: "banner" }, `Could not load evidence: ${e.message}`));
    $("#meta").textContent = "Evidence unavailable";
  } finally { btn.disabled = false; }
}
$("#refresh").addEventListener("click", load);
$("#auto").addEventListener("change", (e) => { clearInterval(timer); timer = e.target.checked ? setInterval(load, 15000) : null; });

// Tooltip for any element with data-tip: on hover and on keyboard focus.
const tipEl = $("#tooltip");
function showTip(target, x, y) {
  tipEl.textContent = target.dataset.tip;
  tipEl.style.display = "block";
  const r = tipEl.getBoundingClientRect();
  tipEl.style.left = `${Math.min(window.innerWidth - r.width - 8, x + 12)}px`;
  tipEl.style.top = `${Math.min(window.innerHeight - r.height - 8, y + 14)}px`;
}
document.addEventListener("pointerover", (e) => { const t = e.target.closest("[data-tip]"); if (t) showTip(t, e.clientX, e.clientY); });
document.addEventListener("pointermove", (e) => { const t = e.target.closest("[data-tip]"); if (t) showTip(t, e.clientX, e.clientY); else tipEl.style.display = "none"; });
document.addEventListener("pointerout", (e) => { if (!e.relatedTarget?.closest?.("[data-tip]")) tipEl.style.display = "none"; });
document.addEventListener("focusin", (e) => { const t = e.target.closest("[data-tip]"); if (t) { const r = t.getBoundingClientRect(); showTip(t, r.left, r.bottom); } });
document.addEventListener("focusout", () => { tipEl.style.display = "none"; });
load();
