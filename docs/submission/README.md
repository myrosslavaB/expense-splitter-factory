# Software Factories assignment: submission guide

> **In the public repository** `expense-splitter-factory`, this guide is on `main` (there is no `submission` branch). The commands in section 4 use the published SHAs and run as written. The other sections keep the SHAs recorded at run time, because the evidence files and folders are named after them; [docs/publication/sha-map.md](../publication/sha-map.md) maps each one to its published SHA.

**Product:** Expense Splitter `v2.0.0`. It is a .NET 10 console application that splits shared expenses and settles balances, built by a software factory. The product release is tag `v2.0.0` (commit `7bcaf8b`, recorded `46844c8`; release commit `699cc83`, recorded `c902339`).

Everything below was produced by the factory in this repository. No application code was written or repaired by hand. Numbers are taken from committed evidence, and the commands in section 4 were re-run on 2026-12-28.

## 1. Factory architecture

```
 docs/requirements.md ─► OpenSpec specs ─► acceptance/cases.json (frozen in a baseline commit)
                                                   │
 human approves baseline ─► npm run factory:run -- --baseline <sha> --slice <name>
                                                   │
        ┌───────────────── up to 3 attempts ───────┴───────────────────────────┐
        │ 1 Maker: Claude Code in a temp workspace (file tools only)             │
        │ 2 Integrity: protected files == baseline; import only allowed sources │
        │ 3 Commit candidate on factory/<run-id>                                │
        │ 4 Verifier (from the baseline commit): build + black-box cases in     │
        │   Docker (no network, read-only, non-root, no capabilities)           │
        │ 5 Unit tests in Docker                                                │
        │ 6 Checker: Codex, read-only, fresh session; critical/high = blocking  │
        │ fail ─► failure summary goes to the next attempt                      │
        └────────────────────────────────────────────────────────────────────────┘
                                                   │
        ACCEPTED │ ATTEMPTS_EXHAUSTED │ INTEGRITY_VIOLATION │ REVIEW_FAILED │ INVALID_START
                                                   │
                     evidence/<candidate-sha>/, evidence/runs/<run-id>.json ─► human approves delivery
```

| Component | File |
|---|---|
| Runner (attempts, integrity, import, stop conditions) | `factory/run.mjs`, `factory/lib.mjs` |
| Maker and checker invocation | `factory/agents.mjs`, `factory/review.mjs` |
| Deterministic verifier (`acceptance-test`) | `factory/verify.mjs` (+ `factory/web-verify.mjs` for the deferred web slice) |
| Preflight (sandbox and agent boundary probes) | `factory/preflight.mjs` → `docs/qa/preflight.json` |
| Factory self-tests | `factory/factory.test.mjs` |
| Traceability (requirement → spec → case) | `scripts/check-traceability.mjs` |
| Read-only evidence dashboard | `dashboard/` |

The factory's own requirements are FAC-1 to FAC-12 in `docs/factory-requirements.md`; the plan is in `docs/factory-plan.md`.

## 2. Agent roles and isolation boundaries

| Role | Who | Can | Cannot |
|---|---|---|---|
| Human owner | Student | Approve specification, baselines, runs and delivery | Is not involved inside a run |
| Maker | Claude Code 2.1.358 | Read and write files in a temporary workspace outside the repository (`--restricted --safe-mode`, tools Read, Write, Edit, Glob and Grep only; no shell, MCP, hooks, plugins or user settings) | Run commands, reach the repository, or change protected files. Only `.cs` sources (and, for web slices, size-limited `wwwroot` assets) are imported back. |
| Checker | Codex CLI 0.180.0 | Review a supplied copy of the spec and candidate, return structured findings | Write files, run a shell, search the web, or see the repository. It runs ephemeral with `--sandbox read-only`. The runner checks that the review workspace is unchanged. Probes: `evidence/reviewer-permission-probe/` |
| Verifier | `factory/verify.mjs` | Build and run the candidate in Docker images pinned by digest: `--network none --read-only --cap-drop ALL --security-opt no-new-privileges --user 1654:1654`, memory and process limits | It uses no AI. Its code and the cases are loaded from the **baseline** commit, so a candidate can't change them. |
| Runner | `factory/run.mjs` | Orchestrate, commit candidates, write evidence | Continue after an integrity violation or after the third failed attempt |

Protected paths are the specification, OpenSpec, acceptance cases, factory, scripts and build configuration. They are checked against the baseline before and after each attempt and after each review. `npm run factory:preflight` proves the boundaries on this machine (34 of 34 checks; `docs/qa/preflight.json`).

## 3. Delivery history (all runs)

| Run | Slice | Baseline | Attempts | Outcome | Candidate | Acceptance | Unit | Review |
|---|---|---|---|---|---|---|---|---|
| `2026-12-28T12-15-47-127Z` | add-expense-splitting (v1) | `4015027` | 1 of 3 | ACCEPTED, 135.8 s | `4e7cce8` (`v1.0.0`) | 35/35 | 22/22 | approved, 1 medium (KL-1) |
| `2026-12-28T12-55-52-001Z` | add-expense-scope | `62daac3` | 1 of 3 | ACCEPTED, 122.9 s | `d50defe` | 53/53 | 31/31 | approved, 0 |
| `2026-12-28T13-19-22-999Z` | add-weighted-splitting | `d503244` | 1 of 3 | ACCEPTED, 147.9 s | `0f5c084` | 71/71 | 41/41 | approved, 1 medium (KL-1) |
| `2026-12-28T13-30-56-520Z` | add-settlement | `fb8c8f8` | 1 of 3 | ACCEPTED, 115.1 s | `881ccff` | 84/84 | 52/52 | approved, 0 |
| `2026-12-28T14-47-55-208Z` | add-web-adapter | `d8688e6` | 3 of 3 | **ATTEMPTS_EXHAUSTED**, 730.1 s | none | 98/98 ×3 | 74/75, 75/75, 81/81 | blocking ×2 |
| `2026-12-28T15-37-28-391Z` | add-web-adapter | `94668d7` | 3 of 3 | **ATTEMPTS_EXHAUSTED**, 666.1 s | none | 101/101 ×3 | 89/89, 94/94, 96/96 | blocking ×3 |

The four accepted slices were integrated and released as `v2.0.0`. In the regression run, the B3 verifier gave 84/84 and the unit tests gave 52/52; acceptance cases AC-1 to AC-35 produce byte-identical output to `v1.0.0`. The web initiative is deferred; see `docs/web-ui-deferred.md`.

## 4. Reproduction

Prerequisites:
- .NET SDK 10, Node.js 24.21.0 (22.20 or later), Git, and Docker with a Linux engine.
- The pinned images from `README.md` (pull them once).
- `npm ci`.

Claude Code and Codex are needed only to start a new factory run, not to check the evidence.

```sh
git switch main
npm ci
npm run build                 # 0 warnings, 0 errors
npm run spec:validate         # OpenSpec, strict
npm run check:trace           # requirement → spec → case traceability
npm run factory:test          # factory self-tests (28)
npm run factory:preflight     # sandbox and agent boundary probes (34 checks)
node --test dashboard/dashboard.test.mjs

# Known rounding defect is rejected; the correct candidate is accepted by the same verifier and suite
npm run acceptance-test -- --baseline 27309ab --candidate bd2cc6d   # REJECTED 29/35, exit 1  (re-run 2026-12-28, 24 s)
npm run acceptance-test -- --baseline 27309ab --candidate b4d4cf3   # ACCEPTED 35/35, exit 0  (re-run 2026-12-28, 23 s)

# Delivered product against the final baseline
npm run acceptance-test -- --baseline 2b010fd --candidate v2.0.0    # ACCEPTED 84/84, exit 0  (re-run 2026-12-28, 69 s)

# Try the product
echo '{"participants":[1,2,3],"expenses":[{"payerId":1,"amount":1000}],"settle":true}' | dotnet run --project src/ExpenseSplitter -c Release

# Evidence dashboard (read-only, 127.0.0.1:4178)
node dashboard/serve.mjs
```

SHAs in these commands and in the evidence:

| Commit | Recorded SHA (evidence, video) | Published SHA (commands) |
|---|---|---|
| Baseline (v1) | `4015027` | `27309ab` |
| Defective candidate | `39c469e` | `bd2cc6d` |
| Correct candidate (`v1.0.0`) | `4e7cce8` | `b4d4cf3` |
| Baseline B3 (v2.0.0 verifier) | `fb8c8f8` | `2b010fd` |

The re-run times in the comments were measured with the recorded SHAs.

Add `--evidence <empty folder>` to `acceptance-test` to keep the new evidence out of the repository. A new factory run (`npm run factory:run -- --baseline <sha> --slice <name>`) needs a clean tree and signed-in agents. It produces new candidates, so its verdict may differ from the recorded one: the agents aren't deterministic. The verifier is deterministic.

## 5. Known rounding defect rejected, correct candidate accepted (FAC-9, FAC-10)

| | Defective | Correct |
|---|---|---|
| Commit | `39c469e55bb269da6596b08263cdd55b3b34844a` (published `bd2cc6d`, branch `experiment/v1-rounding-defect`) | `4e7cce8d199ceee9ce3c9fdc1b06d8284bb64f3d` (published `b4d4cf3`, `v1.0.0`) |
| Difference | One line in `Splitter.cs`: remainder units are not allocated | — |
| Verifier and suite | v1 baseline `4015027` (published `27309ab`; not B1), 35 cases | Same |
| Verdict | **REJECTED 29/35**, exit 1. Failed cases AC-3, AC-4, AC-5, AC-7, AC-10 and AC-11 | **ACCEPTED 35/35**, exit 0 |
| Attribution | The failed cases are exactly the cases whose total has a remainder. Each failing output equals the predicted base-share-only output; every other case matches `v1.0.0` | — |

Evidence: `evidence/experiments/v1-rounding-defect/` (`attribution.json`, `console-runs.json`, a `verification.json` per candidate). The dashboard has a side-by-side view of the two candidates.

## 6. Retry and stop-condition evidence (FAC-6, FAC-7)

| Behaviour | Real-run evidence | Self-test (`factory/factory.test.mjs`) |
|---|---|---|
| Stop on success | Four runs stopped at attempt 1 with ACCEPTED; no second attempt was started | "an accepted and approved candidate stops the run" |
| At most three attempts | Both web runs: `maxAttempts` 3, exactly three candidates committed (`git log factory/2026-12-28T15-37-28-391Z`), outcome ATTEMPTS_EXHAUSTED, no fourth attempt | "a failing agent gets exactly three attempts and each candidate is committed" |
| Each failure type counts as an attempt | Unit-test failure (`6fe49e8`: 74/75) and blocking review findings (5 candidates), each after full acceptance passes | "failed unit tests and failed reviews stop acceptance", "review runs only after successful verification" |
| Failure fed to the next attempt | Run 1: attempt 1 failed `DotnetHostTests.RecognizesDotnetHost`; attempt 2 passed it. The feedback text itself is not stored (see section 8) | "blocking review findings feed the next attempt" |
| Timeouts (maker 15 min, review 10 min, build 2 min, unit tests 60 s, case 10 s) | No real run reached a timeout | "timeouts end the process and count as failed attempts" |
| Integrity and start conditions | None occurred in real runs | "changes to protected files are detected", "tampering during an attempt stops the run", "a dirty working tree prevents the run", the engine-change tests |

Records: `evidence/runs/<run-id>.json` (outcome, attempts, results), `evidence/<candidate-sha>/` (verification, unit tests, review). In the dashboard, the run history filter separates accepted and rejected runs and shows each run's stop condition.

## 7. Evidence paths and commit SHAs

| What | SHA / ref | Evidence |
|---|---|---|
| v1 baseline (spec, cases, factory) | `4015027` | `docs/current-state.md` (setup checks) |
| v1 accepted | `4e7cce8` (`v1.0.0`) | `evidence/4e7cce8…/`, `evidence/runs/2026-12-28T12-15-47-127Z.json` |
| Rounding-defect candidate | `39c469e` | `evidence/experiments/v1-rounding-defect/` |
| v2 baselines B1, B2, B3 | `62daac3`, `d503244`, `fb8c8f8` | `evidence/baselines/B1-62daac3/`, `B2-d503244/`, `B3-fb8c8f8/` (`readiness.json`) |
| v2 accepted candidates | `d50defe`, `0f5c084`, `881ccff` (`v2-s1/s2/s3-accepted`) | `evidence/<sha>/`, matching run records |
| Release | `c902339` (release commit), `46844c8` (`v2.0.0`) | `evidence/release/v2.0.0/`, `docs/release-notes-v2.0.0.md` |
| Web baselines WB1, WB1′ | `d8688e6`, `94668d7` | `evidence/baselines/WB1-d8688e6/`, `WB1prime-94668d7/` |
| Web candidates (not accepted) | `6fe49e8`, `670e19d`, `2c4d3d5`, `4e5ea4e`, `87d0bb3`, `ab3ed7e` (`w-s1-run1/2-attempt1..3`) | `evidence/<sha>/`, `docs/web-ui-deferred.md` |
| Evidence commits for the web runs | `f258d46`, `1fffd56` | — |
| Sanitization record | — | `evidence/SANITIZATION.json` (raw originals stay local in the ignored `evidence-raw/`) |
| Independent checks of the suites | — | `docs/qa/s2-independent-check.json`, `s3-…`, `wb1-…`, `wb1prime-independent-check.json` |

## 8. Known limitations

1. **KL-1:** input over about 2 GiB ends with an unhandled exception instead of `INVALID_JSON`. This is a medium review finding, open in v1.0.0 and v2.0.0 (`docs/known-limitations.md`).
2. **The web UI is deferred.** Two W-S1 runs passed every acceptance case but not the review. Open findings WF-1 to WF-5 are in `docs/web-ui-deferred.md`; the main one is engine lifetime when the adapter stops.
3. **Some review findings can't be detected by black-box tests.** Races, shutdown behaviour and the strength of unit tests depend on the non-deterministic LLM review; the same code can get different findings in different runs.
4. **Trust assumptions.**
   - The maker's boundary is Claude Code's restricted tool set in a temporary folder, not an OS sandbox.
   - The runner, the owner's account, Docker and the pinned images are trusted.
   - Candidate code runs only in Docker.
5. **Gaps in the evidence.**
   - The feedback text passed between attempts and the review duration aren't stored.
   - The WB1 and WB1′ readiness records were written after the fact, from results reported in the session (marked in the files).
6. **Agent runs can't be replayed exactly.** Only verifier verdicts are reproducible.
7. **Host suspension.** Case timeouts are measured in wall-clock time. One baseline check failed AC-6 while the laptop was asleep; the rerun passed (`evidence/baselines/WB1-d8688e6-rerun/`).
8. **Platform.** Runs were made on Windows 11 with Docker Desktop (Linux engine) only.
9. **Privacy items in history.** P-1, P-2 and P-3 are described in `docs/submission/publication-plan.md`.
