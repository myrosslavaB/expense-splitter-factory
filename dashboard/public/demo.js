// Presentation mode of the read-only factory dashboard. Every number, SHA, command and output on these screens comes
// from /api/evidence (committed, sanitized evidence). Screens that replay past executions are labelled as recorded
// evidence; nothing here starts a run, and values the evidence doesn't hold are shown as "not recorded".
"use strict";

const $ = (sel) => document.querySelector(sel);
function el(tag, props = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") n.className = v;
    // Styles go through the CSSOM: the page's CSP blocks inline style attributes.
    else if (k === "style") for (const decl of v.split(";")) { const i = decl.indexOf(":"); if (i > 0) n.style.setProperty(decl.slice(0, i).trim(), decl.slice(i + 1).trim()); }
    else n.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) n.append(c instanceof Node ? c : String(c));
  return n;
}
const short = (sha) => (typeof sha === "string" && /^[0-9a-f]{40}$/.test(sha) ? sha.slice(0, 7) : sha ?? "—");
const sha = (s) => (s ? el("code", { title: s }, short(s)) : el("span", { class: "muted" }, "none"));
function dur(ms) {
  if (ms === null || ms === undefined) return "not recorded";
  if (ms < 1000) return `${ms} ms`;
  const s = ms / 1000;
  return s < 60 ? `${s.toFixed(1)} s` : `${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, "0")} s`;
}
const when = (iso) => (iso ? new Date(iso).toLocaleString() : "not recorded");
const MARK = { pass: "✓", fail: "✗", "not-run": "–", missing: "?", warn: "!" };
const chip = (status, label, cls = "") => el("span", { class: `chip ${status} ${cls}` }, el("span", { class: "mark", "aria-hidden": "true" }, MARK[status] ?? "?"), label);
const frac = (r) => (r && r.passed != null ? `${r.passed}/${r.expected ?? r.total}` : "not recorded");
const kv = (pairs) => el("dl", { class: "kv-demo" }, pairs.flatMap(([k, v]) => [el("dt", {}, k), el("dd", {}, v ?? el("span", { class: "muted" }, "not recorded"))]));
const details = (summary, ...body) => el("details", {}, el("summary", {}, summary), ...body);
const pre = (text) => el("pre", {}, text);
// Readable JSON for the screen: top-level properties on their own lines, each array element on one line.
function compactJson(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return JSON.stringify(v);
  const val = (x) => (Array.isArray(x) && x.some((y) => y && typeof y === "object") ? `[\n${x.map((y) => `    ${JSON.stringify(y)}`).join(",\n")}\n  ]` : JSON.stringify(x));
  return `{\n${Object.entries(v).map(([k, x]) => `  ${JSON.stringify(k)}: ${val(x)}`).join(",\n")}\n}`;
}
const missing = (what) => el("p", { class: "demo-error" }, `No evidence for this screen: ${what}`);
const recordedBadge = (text) => el("span", { class: "recorded" }, text);

// ---------- screens ----------
function introScreen(P, D) {
  const i = P.intro, rc = i.requirementCounts ?? {};
  const fr = (rc["FR · MVP"] ?? 0) + (rc["FR · v2"] ?? 0), nfr = (rc["NFR · MVP"] ?? 0) + (rc["NFR · v2"] ?? 0);
  const v2 = D.overview.tags.find((t) => t.name === "v2.0.0");
  return {
    title: "Expense Splitter, built by a software factory",
    body: [
      el("p", { class: "lede" }, i.overview[0] ?? ""),
      el("div", { class: "cols wide-left" },
        el("div", { class: "panel note" }, el("h3", {}, "The product requirement"),
          ...i.overview.slice(1).map((p) => el("p", {}, p)),
          el("div", { class: "cols c3" },
            el("div", { class: "stat" }, el("span", { class: "big" }, String(fr)), el("span", { class: "label" }, `functional requirements (${rc["FR · MVP"] ?? 0} MVP + ${rc["FR · v2"] ?? 0} v2)`)),
            el("div", { class: "stat" }, el("span", { class: "big" }, String(nfr)), el("span", { class: "label" }, `non-functional (${rc["NFR · MVP"] ?? 0} MVP + ${rc["NFR · v2"] ?? 0} v2)`)),
            el("div", { class: "stat" }, el("span", { class: "big" }, "v2.0.0"), el("span", { class: "label" }, el("span", {}, "delivered release, tag → ", sha(v2?.commit))))),
          el("p", { class: "small muted" }, `Source: ${i.source}. Every requirement uses the verification method acceptance-test.`)),
        el("div", { class: "panel" }, el("h3", {}, "The assignment: factory requirements"),
          el("ol", { class: "small" }, i.factoryRequirements.map((f) => el("li", {}, el("b", {}, f.id), " ", f.title))))),
      el("div", { class: "chips", style: "margin-top:0.9em" }, ["Requirement", "OpenSpec spec", "Acceptance case", "Baseline commit", "Candidate commit", "Evidence"].flatMap((t, k, a) => [el("span", { class: "tag" }, t), k < a.length - 1 ? el("span", { class: "muted" }, "→") : null])),
    ],
  };
}

function architectureScreen(P) {
  const a = P.architecture, t = a.limits.timeoutsMs ?? {};
  const cmd = a.caseCommand ?? "";
  const flags = [["--network none", /--network none/], ["--read-only", /--read-only/], ["--cap-drop ALL", /--cap-drop ALL/], ["no-new-privileges", /no-new-privileges/], ["non-root --user 1654:1654", /--user 1654:1654/], ["--memory 512m", /--memory 512m/], ["--pids-limit 128", /--pids-limit 128/], ["image pinned by digest", /@sha256:/]]
    .map(([label, re]) => (re.test(cmd) ? chip("pass", label) : chip("missing", `${label}: not in recorded command`)));
  const codex = a.checker.args ?? [];
  const codexFlags = [["--sandbox read-only", codex.join(" ").includes("--sandbox read-only")], ["--ephemeral", codex.includes("--ephemeral")], ["web search disabled", codex.join(" ").includes("--web-search disabled")], ["shell tool disabled", codex.join(" ").includes("--disable shell_tool")]];
  return {
    title: "Factory architecture: Maker–Checker with a deterministic gate",
    body: [
      el("div", { class: "flow" },
        el("div", { class: "step human" }, el("div", { class: "who" }, "Human"), el("div", { class: "what" }, "approves spec, baseline and delivery")),
        el("div", { class: "step" }, el("div", { class: "who" }, "Baseline commit"), el("div", { class: "what" }, "frozen spec + acceptance cases + factory")),
        el("div", { class: "step maker" }, el("div", { class: "who" }, "Maker · Claude Code"), el("div", { class: "what" }, "temp workspace, file tools only")),
        el("div", { class: "step" }, el("div", { class: "who" }, "Integrity + import"), el("div", { class: "what" }, "protected files == baseline; .cs only")),
        el("div", { class: "step verifier" }, el("div", { class: "who" }, "Verifier · Docker"), el("div", { class: "what" }, "build + black-box cases from the baseline")),
        el("div", { class: "step verifier" }, el("div", { class: "who" }, "Unit tests · Docker"), el("div", { class: "what" }, "maker's tests, sandboxed")),
        el("div", { class: "step checker" }, el("div", { class: "who" }, "Checker · Codex"), el("div", { class: "what" }, "read-only review, fresh session")),
        el("div", { class: "step" }, el("div", { class: "who" }, "Outcome"), el("div", { class: "what" }, "ACCEPTED or a stop condition"))),
      el("div", { class: "loopback" }, `Any failure → failure summary to the maker → next attempt · at most ${a.limits.maxAttempts ?? "?"} attempts, then ATTEMPTS_EXHAUSTED`),
      el("div", { class: "cols c3" },
        el("div", { class: "panel" }, el("h3", {}, "Maker: Claude Code ", el("span", { class: "muted small" }, a.versions?.claude ?? "")),
          el("div", { class: "chips" }, (a.maker?.tools ?? []).map((x) => el("span", { class: "tag" }, x))),
          el("p", { class: "small" }, "No shell tool. ", (a.maker?.args ?? []).filter((x) => /^--(restricted|safe-mode|strict-mcp-config|no-session-persistence)$/.test(x)).join(" "), ". Runs outside the repository; only C# sources are imported back.")),
        el("div", { class: "panel" }, el("h3", {}, "Checker: Codex ", el("span", { class: "muted small" }, a.versions?.codex ?? "")),
          el("div", { class: "chips" }, codexFlags.map(([l, ok]) => chip(ok ? "pass" : "missing", l))),
          el("p", { class: "small" }, "Blocking severities: ", el("b", {}, (a.checker.blockingSeverities ?? []).join(", ") || "not recorded"), ". Reviews only after acceptance and unit tests pass.")),
        el("div", { class: "panel" }, el("h3", {}, "Verifier sandbox (recorded case command)"), el("div", { class: "chips" }, flags))),
      el("div", { class: "cols c2", style: "margin-top:0.9em" },
        el("div", { class: "panel" }, el("h3", {}, "Execution limits"),
          el("div", { class: "cols c3" },
            el("div", { class: "stat" }, el("span", { class: "big" }, String(a.limits.maxAttempts ?? "?")), el("span", { class: "label" }, "attempts per run")),
            el("div", { class: "stat" }, el("span", { class: "big" }, dur(t.agent)), el("span", { class: "label" }, "maker attempt")),
            el("div", { class: "stat" }, el("span", { class: "big" }, dur(t.review)), el("span", { class: "label" }, "review"))),
          el("p", { class: "small muted" }, `Build ${dur(t.build)} · unit tests ${dur(t.unit)} · one acceptance case ${dur(t.case)}`)),
        el("div", { class: "panel" }, el("h3", {}, "Boundaries proven on this machine"),
          a.preflight ? el("p", {}, chip(a.preflight.passed ? "pass" : "fail", `Preflight ${a.preflight.checksPassed}/${a.preflight.checks} checks`), " ", el("span", { class: "muted small" }, when(a.preflight.at))) : el("p", { class: "muted" }, "Preflight not recorded"),
          el("p", { class: "small" }, "Reviewer permission probes: ", a.reviewerProbes.map((p) => `${p.name} ${p.verdict ?? "not recorded"}`).join(" · ") || "none"))),
      details("Exact arguments (from factory/agents.mjs) and the recorded case command",
        el("p", { class: "small" }, "Maker:"), pre(`claude ${(a.maker?.args ?? []).join(" ")}`),
        el("p", { class: "small" }, "Checker:"), pre(`codex ${codex.join(" ")}`),
        el("p", { class: "small" }, "Acceptance case container (release verification):"), pre(`docker ${cmd}`),
        el("p", { class: "small" }, "Protected paths:"), pre((a.protectedPaths ?? []).join("\n"))),
    ],
  };
}

let replayTimer = null;
function timelineScreen(P) {
  const runs = P.timeline;
  if (!runs.length) return { title: "Successful factory runs", body: [missing("no accepted run records")] };
  const max = Math.max(...runs.map((r) => r.stages.reduce((n, s) => n + (s.durationMs ?? 0), 0)));
  const rows = runs.map((r) => {
    const timed = r.stages.filter((s) => s.durationMs);
    const segs = timed.map((s, k) => el("div", { class: `seg${k % 2 ? " light" : ""}`, style: `width:${(s.durationMs / max) * 100}%`, title: `${s.name}: ${dur(s.durationMs)}` }, s.durationMs / max > 0.16 ? `${s.name} ${dur(s.durationMs)}` : ""));
    const chips = r.stages.map((s) => chip(s.status === "pass" ? "pass" : s.status === "fail" ? "fail" : "missing", `${s.name} · ${s.id === "acceptance" ? frac(r.acceptance) + " · " : s.id === "unit" ? frac(r.unitTests) + " · " : s.id === "review" && r.review ? `${r.review.status}, ${r.review.findings} finding(s) · ` : ""}${s.durationMs ? dur(s.durationMs) : s.id === "review" ? "time not recorded" : dur(s.durationMs)}`));
    return { r, segs, chips, node: el("div", { class: "run-row" },
      el("div", {}, el("div", { class: "who" }, r.slice), el("div", { class: "small muted" }, when(r.startedAt)), el("div", { class: "small" }, "baseline ", sha(r.baseline), " → ", sha(r.candidate), r.tag ? ` (${r.tag})` : "")),
      el("div", {}, el("div", { class: "gantt", role: "img", "aria-label": `${r.slice}: ${timed.map((s) => `${s.name} ${dur(s.durationMs)}`).join(", ")}` }, segs), el("div", { class: "stage-chips" }, chips)),
      el("div", { class: "total" }, dur(r.durationMs), el("div", { class: "small muted" }, `${r.attemptsUsed} of ${r.maxAttempts} attempts`))) };
  });
  const btn = el("button", { type: "button" }, "▶ Replay recorded timeline");
  btn.addEventListener("click", () => replay(rows));
  return {
    title: "Successful runs: four slices, each accepted on attempt 1",
    recorded: "Recorded evidence · playback of past runs, not a live execution",
    body: [
      el("div", { class: "replay-bar" }, btn, el("span", { class: "small muted" }, "Compressed replay of the recorded stage durations. Bars share one time scale; review duration is not recorded by the runner.")),
      el("div", { class: "panel" }, rows.map((x) => x.node)),
      el("div", { class: "cols c4", style: "margin-top:0.9em" },
        el("div", { class: "stat" }, el("span", { class: "big" }, String(runs.length)), el("span", { class: "label" }, "runs ACCEPTED")),
        el("div", { class: "stat" }, el("span", { class: "big" }, String(runs.reduce((n, r) => n + r.attemptsUsed, 0))), el("span", { class: "label" }, "attempts used in total")),
        el("div", { class: "stat" }, el("span", { class: "big" }, dur(runs.reduce((n, r) => n + (r.durationMs ?? 0), 0))), el("span", { class: "label" }, "total wall time")),
        el("div", { class: "stat" }, el("span", { class: "big" }, frac(runs.at(-1).acceptance)), el("span", { class: "label" }, "cases in the last run"))),
      details("Run records and stop conditions", el("table", { class: "tbl" },
        el("thead", {}, el("tr", {}, ["Run", "Started", "Finished", "Duration", "Stop condition", "Evidence"].map((h) => el("th", {}, h)))),
        el("tbody", {}, runs.map((r) => el("tr", {}, el("td", {}, r.runId), el("td", {}, when(r.startedAt)), el("td", {}, when(r.finishedAt)), el("td", {}, dur(r.durationMs)), el("td", {}, r.stopCondition ?? "—"), el("td", {}, el("code", {}, r.evidence))))))),
    ],
  };
}
function replay(rows) {
  clearTimeout(replayTimer);
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const steps = [];
  for (const row of rows) {
    row.segs.forEach((s) => s.classList.add("pending"));
    row.chips.forEach((c) => c.classList.add("dim"));
    row.r.stages.forEach((st, k) => steps.push(() => { const seg = row.segs[row.r.stages.filter((x) => x.durationMs).indexOf(st)]; if (seg) seg.classList.remove("pending"); row.chips[k].classList.remove("dim"); }));
  }
  if (reduce) { steps.forEach((f) => f()); return; }
  let k = 0;
  const tick = () => { if (k < steps.length) { steps[k++](); replayTimer = setTimeout(tick, 350); } };
  replayTimer = setTimeout(tick, 250);
}

function experimentScreen(P) {
  const e = P.experiment;
  if (!e) return { title: "Known rounding-defect experiment", body: [missing("evidence/experiments/")] };
  const side = (s, good) => el("div", { class: `panel ${good ? "good" : "bad"}` },
    el("h3", {}, good ? "Correct candidate (v1.0.0)" : "Defective candidate (planted rounding defect)"),
    el("div", { class: `verdict ${good ? "good" : "bad"}` }, `${s.verdict ?? "not recorded"} · ${s.passed}/${s.total}`),
    kv([["Candidate", sha(s.candidate)], ["Commit", s.subject], ["Exit code", s.exitCode != null ? String(s.exitCode) : null], ["Duration", dur(s.durationMs)], ["Recorded at", when(s.startedAt)]]),
    el("div", { class: "cells-lg", role: "img", "aria-label": `${s.passed} of ${s.total} cases passed` }, s.cases.map((c) => el("span", { class: c.passed ? "" : "fail", title: `${c.id}: ${c.passed ? "passed" : "failed"}` }, c.passed ? "" : c.id.replace("AC-", "")))));
  const checks = Object.entries(e.checks ?? {});
  return {
    title: "Known defect rejected, correct candidate accepted, by the same verifier",
    recorded: "Recorded evidence · verifier runs of " + (when(e.defective.startedAt) || ""),
    body: [
      el("div", { class: "vs" }, side(e.defective, false),
        el("div", { class: "mid" }, el("div", { class: "same" }, "Same verifier"), el("div", {}, "and same suite"), el("div", { class: "big" }, "="), el("div", {}, "baseline ", sha(e.baseline)), el("div", { class: "small" }, e.suite ? `${e.suite.cases} cases` : "")),
        side(e.accepted, true)),
      el("div", { class: "panel note", style: "margin-top:0.9em" },
        el("p", {}, "The defect drops the remainder units. The rejection fails exactly the cases whose total has a remainder: ", el("b", {}, (e.failedCases ?? []).join(", ")), "."),
        el("div", { class: "chips" }, checks.map(([k, v]) => typeof v === "boolean" ? chip(v ? "pass" : "fail", k)
          : el("span", { class: "tag" }, `${k}: ${String(v).replace(/^(\d+)\t(\d+)\t/, "+$1 −$2 ")}`)))),
      details("Commands and evidence",
        pre(`${e.defective.command}\n→ exit ${e.defective.exitCode}, ${e.defective.verdict} ${e.defective.passed}/${e.defective.total}\n\n${e.accepted.command}\n→ exit ${e.accepted.exitCode}, ${e.accepted.verdict} ${e.accepted.passed}/${e.accepted.total}`),
        el("p", { class: "small" }, "Defect branch ", el("code", {}, e.defectBranch ?? "—"), " · evidence ", el("code", {}, e.evidence), " · conclusion ", el("code", {}, e.conclusion ?? "—")),
        el("table", { class: "tbl" }, el("tbody", {}, checks.map(([k, v]) => el("tr", {}, el("td", {}, k), el("td", {}, String(v))))))),
    ],
  };
}

function evolutionScreen(P) {
  const ev = P.evolution;
  if (!ev) return { title: "Product evolution", body: [missing("evidence/release/v2.0.0/release.json")] };
  const maxA = Math.max(...ev.slices.map((s) => s.acceptance?.total ?? 0)), maxU = Math.max(...ev.slices.map((s) => s.unitTests?.total ?? 0));
  const final = ev.regression.find((g) => g.target?.includes(ev.releaseCommit)) ?? ev.regression.at(-1);
  const names = { "add-expense-splitting": "Equal split (v1)", "add-expense-scope": "Expense-specific participants", "add-weighted-splitting": "Weighted splitting", "add-settlement": "Settlement" };
  return {
    title: "From v1.0.0 to v2.0.0: every slice reruns every earlier test",
    recorded: "Recorded evidence · release record",
    body: [
      el("div", { class: "evo" },
        ev.slices.map((s) => el("div", { class: "col" },
          el("div", { class: "kicker" }, s.label ?? s.slice), el("div", { class: "who" }, names[s.slice] ?? s.slice),
          el("div", { class: "small muted" }, "acceptance cases"),
          el("div", { class: "bar-v" }, el("div", { style: `height:${((s.acceptance?.total ?? 0) / maxA) * 100}%` }, frac(s.acceptance))),
          el("div", { class: "small muted" }, "unit tests"),
          el("div", { class: "bar-v short" }, el("div", { style: `height:${((s.unitTests?.total ?? 0) / maxU) * 100}%` }, frac(s.unitTests))),
          el("div", { class: "small" }, sha(s.baseline), " → ", sha(s.candidate)),
          el("div", { class: "small muted" }, `${s.attempts} attempt · ${s.review}`))),
        el("div", { class: "panel good release" }, el("div", { class: "kicker" }, ev.release), el("h3", {}, "Release regression"),
          el("div", { class: "verdict good" }, `${final?.verdict ?? "—"} ${final?.passed ?? "?"}/${final?.expected ?? "?"}`),
          el("p", {}, `Unit tests ${final?.unit ? `${final.unit.total - final.unit.failed}/${final.unit.total}` : "not recorded"} · release commit `, sha(ev.releaseCommit)),
          el("p", { class: "small" }, "Verifier baseline ", sha(/^[0-9a-f]{40}/.exec(ev.verifierBaseline ?? "")?.[0]), (/\((\w+)\)/.exec(ev.verifierBaseline ?? "")?.[0] ?? "")))),
      el("div", { class: "cols c2", style: "margin-top:0.9em" },
        el("div", { class: "panel note" }, el("h3", {}, "Backward compatibility"), el("p", { class: "small" }, ev.compatibility ?? "not recorded")),
        el("div", { class: "panel note" }, el("h3", {}, "No test removed or weakened"), el("p", { class: "small" }, ev.noTestsRemovedOrWeakened?.acceptance ?? ""), el("p", { class: "small" }, ev.noTestsRemovedOrWeakened?.unit ?? ""))),
      details("Regression commands", pre(ev.regression.map((g) => `${g.command}\n→ ${g.verdict} ${g.passed}/${g.expected} in ${dur(g.durationMs)}; unit tests ${g.unit ? `${g.unit.total - g.unit.failed}/${g.unit.total}` : "not recorded"}`).join("\n\n")),
        el("p", { class: "small" }, "Evidence ", el("code", {}, ev.evidence))),
    ],
  };
}

function failuresScreen(P) {
  const f = P.failures;
  if (!f.runs.length) return { title: "Rejected runs", body: [missing("no rejected run records")] };
  const sev = (bs) => Object.entries(bs ?? {}).map(([k, n]) => `${n} ${k}`).join(", ") || "no findings";
  const attempt = (a) => {
    const unitOk = a.unitTests && a.unitTests.passed === a.unitTests.total;
    const blocking = a.blockingFindings[0];
    return el("div", { class: "attempt" },
      el("div", { class: "head" }, el("b", {}, `Attempt ${a.attempt}`), sha(a.candidate)),
      el("div", { class: "stage-chips" },
        (() => { const m = a.stages.find((x) => x.id === "maker"); return chip(m?.status === "pass" ? "pass" : m?.status === "fail" ? "fail" : "missing", `Maker ${dur(a.makerMs)}`); })(),
        chip(a.acceptance && a.acceptance.passed === a.acceptance.expected ? "pass" : "fail", `Acceptance ${frac(a.acceptance)}`),
        a.unitTests ? chip(unitOk ? "pass" : "fail", `Unit ${frac(a.unitTests)}`) : chip("not-run", "Unit not run"),
        a.review && a.review.status !== "not reached" && unitOk ? chip(a.review.blocking ? "fail" : "pass", `Review: ${sev(a.review.bySeverity)}`) : chip("not-run", "Review not reached")),
      el("div", { class: "small", style: "margin-top:0.3em" }, el("b", {}, a.result)),
      blocking ? el("div", { class: "finding" }, el("b", {}, `${blocking.severity} · ${blocking.category}`), " ", blocking.description.length > 150 ? `${blocking.description.slice(0, 150)}…` : blocking.description) : null);
  };
  return {
    title: "Web API slice: every acceptance case passed, no candidate was accepted",
    recorded: "Recorded evidence · two past runs, not live",
    body: [
      f.runs.map((r) => el("div", { class: "run-block" },
        el("div", { class: "stop" }, chip("fail", r.outcome), el("span", {}, `${r.stopCondition?.attemptsFailed ?? "?"} of ${r.stopCondition?.maxAttempts ?? "?"} attempts failed → run stopped`),
          el("span", { class: "muted small" }, "· run ", r.runId, " · baseline ", sha(r.baseline), ` · ${dur(r.durationMs)}`)),
        el("div", { class: "attempts" }, r.attempts.map(attempt)))),
      el("div", { class: "panel note small" }, "Between the runs the run-1 findings became regression cases API-15 to API-17 (baseline ", sha(f.regressionDemonstration?.baseline), "): ",
        (f.regressionDemonstration?.gates ?? []).map((g) => `${short(/--candidate (\w+)/.exec(g.command)?.[1])} ${g.result}`).join(" · "),
        ". No candidate was fixed by hand; the initiative is deferred (", el("code", {}, f.deferral ?? "—"), ")."),
      details("All blocking findings", f.runs.flatMap((r) => r.attempts.flatMap((a) => a.blockingFindings.map((x) => el("p", { class: "small" }, el("b", {}, `${short(a.candidate)} · ${x.severity} · ${x.category}`), ` ${x.location}: ${x.description}`))))),
    ],
  };
}

function productScreen(P) {
  const p = P.product;
  if (!p || p.missing) return { title: "Expense Splitter v2.0.0", body: [missing(p?.missing ?? "product case")] };
  let pretty = p.input;
  try { pretty = compactJson(JSON.parse(p.input)); } catch { /* keep the recorded text */ }
  const out = p.output;
  const outPretty = out ? compactJson(out) : p.recordedOutput;
  const labels = { inputHasWeightedSplit: "input has a weighted split", inputHasEqualSplit: "input has an equal split", inputRequestsSettlement: "input requests settlement", sharesAddUpToTotal: "shares add up to the total", balancesSumToZero: "balances sum to zero", settlementsClearEveryBalance: "transfers clear every balance" };
  return {
    title: "Expense Splitter v2.0.0: weighted splitting and settlement",
    recorded: "Recorded evidence · release verification output, not a live run",
    body: [
      el("div", { class: "io" },
        el("div", { class: "panel" }, el("h3", {}, `Input: acceptance case ${p.caseId}`), el("pre", { class: "json" }, pretty)),
        el("div", { class: "arrow" }, el("b", {}, "→"), "dotnet ExpenseSplitter.dll", el("br"), "in the Docker sandbox", el("br"), `exit ${p.exitCode} · ${dur(p.durationMs)}`),
        el("div", { class: "panel good" }, el("h3", {}, "Recorded output (stdout)"), el("pre", { class: "json" }, outPretty))),
      out ? el("div", { class: "cols c2", style: "margin-top:0.9em" },
        el("div", { class: "panel" }, el("h3", {}, `Balances · total ${out.total}`), el("table", { class: "tbl" },
          el("thead", {}, el("tr", {}, ["Participant", "Paid", "Share", "Balance"].map((h) => el("th", {}, h)))),
          el("tbody", {}, out.participants.map((x) => el("tr", {}, el("td", {}, String(x.id)), el("td", {}, String(x.paid)), el("td", {}, String(x.share)), el("td", {}, String(x.balance)))))),
          el("p", { class: "small muted" }, "Amounts in minor units (for example cents).")),
        el("div", { class: "panel" }, el("h3", {}, "Settlement transfers"),
          el("table", { class: "tbl" }, el("thead", {}, el("tr", {}, ["From", "To", "Amount"].map((h) => el("th", {}, h)))),
            el("tbody", {}, (out.settlements ?? []).map((s) => el("tr", {}, el("td", {}, String(s.from)), el("td", {}, String(s.to)), el("td", {}, String(s.amount)))))),
          el("div", { class: "chips", style: "margin-top:0.6em" }, Object.entries(p.checks ?? {}).map(([k, v]) => chip(v ? "pass" : "fail", labels[k] ?? k))),
          el("p", { class: "small muted" }, "Checks computed in the exporter from the recorded input and output."))) : null,
      el("p", {}, chip(p.passed ? "pass" : "fail", `${p.caseId} ${p.passed ? "PASSED" : "FAILED"}`), " ",
        `Requirements ${p.requirements.join(", ")} · release commit `, sha(p.candidate), ` (${p.tag}) · verifier baseline `, sha(p.baseline), ` · suite ${p.verdict} ${frac(p.summary)}`),
      details("Commands and sources", pre(`${p.regressionCommand ?? ""}\n\nCase container:\ndocker ${p.caseCommand ?? ""}`), el("p", { class: "small" }, "Output from ", el("code", {}, p.evidence), " · input from ", el("code", {}, p.inputSource))),
    ],
  };
}

const SCREENS = [
  ["Project", introScreen], ["Architecture", architectureScreen], ["Successful runs", timelineScreen], ["Rounding defect", experimentScreen],
  ["Evolution", evolutionScreen], ["Rejected runs", failuresScreen], ["Result", productScreen],
];

// ---------- navigation ----------
let data = null, current = 0;
function show(i) {
  clearTimeout(replayTimer);
  current = Math.max(0, Math.min(SCREENS.length - 1, i));
  const [name, build] = SCREENS[current];
  let s;
  try { s = build(data.presentation, data); } catch (e) { s = { title: name, body: [missing(e.message)] }; }
  $("#slide").replaceChildren(el("div", { class: "inner" }, el("div", { class: "kicker" }, `${current + 1} · ${name}`), el("h1", {}, s.title), ...s.body));
  $("#badges").replaceChildren(...(s.recorded ? [recordedBadge(s.recorded)] : []));
  $("#counter").textContent = `${current + 1} / ${SCREENS.length}`;
  [...$("#progress").children].forEach((b, k) => { b.classList.toggle("done", k < current); if (k === current) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current"); });
  $("#prev").disabled = current === 0;
  $("#next").disabled = current === SCREENS.length - 1;
  document.title = `${current + 1}/${SCREENS.length} · ${name} — Factory demo`;
  if (location.hash !== `#${current + 1}`) history.replaceState(null, "", `#${current + 1}`);
  $("#slide").scrollTop = 0;
}
function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else document.documentElement.requestFullscreen?.().catch(() => {});
}
async function start() {
  $("#progress").replaceChildren(...SCREENS.map(([name], k) => { const b = el("button", { type: "button", "aria-label": `Screen ${k + 1}: ${name}`, title: `${k + 1}. ${name}` }); b.addEventListener("click", () => show(k)); return b; }));
  $("#prev").addEventListener("click", () => show(current - 1));
  $("#next").addEventListener("click", () => show(current + 1));
  $("#fullscreen").addEventListener("click", toggleFullscreen);
  document.addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.target.closest?.("input, select, textarea")) return;
    if (["ArrowRight", "PageDown"].includes(e.key) || (e.key === " " && e.target === document.body)) { e.preventDefault(); show(current + 1); }
    else if (["ArrowLeft", "PageUp"].includes(e.key)) { e.preventDefault(); show(current - 1); }
    else if (e.key === "Home") { e.preventDefault(); show(0); }
    else if (e.key === "End") { e.preventDefault(); show(SCREENS.length - 1); }
    else if (e.key === "f" || e.key === "F") toggleFullscreen();
  });
  try {
    const res = await fetch("/api/evidence", { cache: "no-store" });
    data = await res.json();
    if (!res.ok || !data.presentation) throw new Error(data.error ?? `HTTP ${res.status}`);
  } catch (e) {
    $("#slide").replaceChildren(el("p", { class: "demo-error" }, `Could not load the recorded evidence: ${e.message}`));
    return;
  }
  window.addEventListener("hashchange", () => { const n = Number(location.hash.slice(1)); if (Number.isInteger(n) && n >= 1 && n - 1 !== current) show(n - 1); });
  const fromHash = Number(location.hash.slice(1));
  show(Number.isInteger(fromHash) && fromHash >= 1 ? fromHash - 1 : 0);
}
start();
