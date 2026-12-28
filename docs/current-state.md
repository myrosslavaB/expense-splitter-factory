# Current State

Date: 2026-12-28
Stage: delivered product `v2.0.0` (console application, release commit `c902339`, tag `v2.0.0` → `46844c8`). Web UI initiative deferred after two W-S1 runs ended with ATTEMPTS_EXHAUSTED. Course submission material prepared in `docs/submission/`. The repository has not been published.

## Approvals

- Product specification: approved.
- Implementation: approved (baseline `4015027`).
- v1 final delivery: approved 2026-12-28 (explicit approval recorded with the Web UI baseline WB1).
- v2 proposal (`openspec/changes/add-flexible-splits-and-settlement`): approved (D3 per-expense rounding, three slices, F1 to F3).
- v2 S1 implementation on B1: run complete, ACCEPTED. Slice approved; candidate kept as tag `v2-s1-accepted`.
- v2 S2 baseline B2 (`d503244`): approved to launch automatically when all readiness checks pass. Run complete, ACCEPTED. Slice approved; candidate kept as tag `v2-s2-accepted`.
- v2 S3 baseline B3 (`fb8c8f8`): approved to launch automatically when all readiness checks pass. Run complete, ACCEPTED. Slice approved; candidate kept as tag `v2-s3-accepted`.
- v2 final delivery: approved 2026-12-28 (OpenSpec task 4.4), released as `v2.0.0`.
- Web UI proposal (`openspec/changes/add-web-interface`, branch `web-ui-planning`): approved 2026-12-28, including decisions W1 to W8 and factory changes F4 to F10.
- API-10 amendment: approved 2026-12-28. `HttpListener` bound to 127.0.0.1 answers a foreign `Host` itself with 404, so API-10 accepts 403 `FORBIDDEN_HOST` or 404 and additionally requires the only listening socket on port 5180 to be 127.0.0.1.
- Web slice W-S1 baseline WB1 (branch `web-ui-planning`): F4 to F10 implemented, 14 API cases active (98 cases with the console suite). Approved to launch automatically when all readiness checks pass.
- W-S1 run 1 on WB1 (`2026-12-28T14-47-55-208Z`): ATTEMPTS_EXHAUSTED, acknowledged. All three candidates passed 98/98 acceptance cases; attempt 1 failed a unit test, attempts 2 and 3 had blocking review findings (symbolic links in `wwwroot`). No candidate accepted. Evidence committed.
- Option 2 approved 2026-12-28: baseline WB1′ from the attempt 3 candidate (not accepted), section 9 clarified, regression cases API-15 to API-17 (101 cases). A new run with a fresh budget of three attempts is approved once WB1′ passes preflight.
- W-S1 run 2 on WB1′ (`2026-12-28T15-37-28-391Z`): ATTEMPTS_EXHAUSTED, verdict preserved. All three candidates passed 101/101 and their unit tests; every review had blocking findings. Evidence committed in `1fffd56`.
- Decision 2026-12-28: no further implementation run, W-S2 not started, Web UI initiative deferred (`docs/web-ui-deferred.md`). `v2.0.0` is the final delivered product for the Software Factories course submission (`docs/submission/`).

## Checks executed during setup

| Check | Result |
|---|---|
| `npm run build` | Passed |
| `npm run spec:validate` | Passed, 1 specification |
| `npm run check:trace` | Passed, 15 requirements covered |
| `npm run factory:test` | Passed, 16 tests |
| `npm run factory:preflight` | Passed, 23 checks, including 8 sandbox checks. Details in `docs/qa/preflight.json` |
| `acceptance-test` on the empty skeleton | Rejected as expected, 0 of 35 cases passed |
| Unit test harness on the empty skeleton | Rejected as expected, 0 tests found |
| `acceptance-test` and unit test stage on the empty skeleton, in the Docker sandbox | Rejected as expected, 0 of 35 cases passed, 0 unit tests found |

The skeleton checks ran in a temporary Git repository before the baseline commit.

## v1 implementation run

| Item | Result |
|---|---|
| Run | `npm run factory:run -- --baseline 4015027`, run `2026-12-28T12-15-47-127Z`, exit 0, 135.8 s, 1 of 3 attempts |
| Accepted candidate | `4e7cce8d199ceee9ce3c9fdc1b06d8284bb64f3d`, tagged `v1.0.0` |
| acceptance-test | ACCEPTED, 35 of 35 |
| Unit tests | 22 of 22 passed |
| Codex review | APPROVED, 0 blocking findings, 1 medium finding, recorded as known limitation KL-1 in `docs/known-limitations.md` |
| Evidence | `evidence/runs/2026-12-28T12-15-47-127Z.json`, `evidence/4e7cce8d199ceee9ce3c9fdc1b06d8284bb64f3d/` |

## Known-defect experiment (factory plan stage 4)

| Item | Result |
|---|---|
| Defective candidate | `39c469e55bb269da6596b08263cdd55b3b34844a` on branch `experiment/v1-rounding-defect`. It is `v1.0.0` with one line changed in `Splitter.cs`: remainder units are not allocated. |
| Verifier | `npm run acceptance-test -- --baseline 4015027 --candidate <sha>`, using the verifier and the 35 cases stored in `4015027` |
| Defective candidate | REJECTED, 29 of 35, exit 1. Failed AC-3, AC-4, AC-5, AC-7, AC-10, AC-11. |
| Accepted candidate, same verifier | ACCEPTED, 35 of 35, exit 0 |
| Attribution | The failed cases are exactly the cases whose total has a remainder. Each failing output equals the predicted base-share-only output, and every other case is identical to `v1.0.0`. |
| Evidence | `evidence/experiments/v1-rounding-defect/` (`attribution.json`, `console-runs.json`, per-candidate `verification.json`) |

Evidence in Git is sanitized as described in `evidence/SANITIZATION.json`. The raw originals stay local in the git-ignored `evidence-raw/`.

Deferred capabilities are listed in `docs/factory-roadmap.md` and have not been run.

## v2 slice S1 baseline B1

| Item | Result |
|---|---|
| Baseline | `62daac3d6123ab97dacdcc6d57d804d2e6d64368` (slice `add-expense-scope`) |
| Acceptance suite | 53 cases expected and present: AC-1 to AC-35 unchanged, AC-36 to AC-53 new. S2 and S3 cases pending. |
| Factory changes | F1 (expected case count), F2 (settlement invariants), F3 (`--slice`) |
| Gates | build, spec:validate, check:trace, factory:test (19 of 19) and factory:preflight (23 of 23) passed. Reference oracle agrees 53 of 53. |
| v1.0.0 against B1 | REJECTED 40 of 53: all v1 cases pass, 13 new cases fail as expected |
| Evidence | `evidence/baselines/B1-62daac3/readiness.json` |

## v2 slice S1 implementation run

| Item | Result |
|---|---|
| Reviewer permission check | Codex reviewer, exact factory invocation. Run 1: no attempt (inconclusive, the prompt forbids file changes). Run 2: 2 shell attempts blocked (`exec_command` unavailable), 3 `apply_patch` attempts failed (approval rejected); workspace and outside file unchanged. Raw events: `evidence/reviewer-permission-probe/` |
| Run | `npm run factory:run -- --baseline 62daac3d6123ab97dacdcc6d57d804d2e6d64368 --slice add-expense-scope`, run `2026-12-28T12-55-52-001Z`, exit 0, 122.9 s, 1 of 3 attempts |
| Candidate | `d50defe46cd73c109e4ef5a3adc41ff430eb9585` on `factory/2026-12-28T12-55-52-001Z` |
| acceptance-test | ACCEPTED, 53 of 53 expected, executed and passed (all 35 v1 cases included) |
| Unit tests | 31 of 31 passed. All 22 v1 tests kept, no line deleted or changed, 9 added (`unit-test-comparison.json`) |
| Codex review | APPROVED, 0 findings |
| Evidence | `evidence/runs/2026-12-28T12-55-52-001Z.json`, `evidence/d50defe46cd73c109e4ef5a3adc41ff430eb9585/` |

## v2 slice S2 baseline B2

| Item | Result |
|---|---|
| Baseline | `d5032442aaaadd9e715e00b87f4ed2415f4e39fe` (slice `add-weighted-splitting`), built on the accepted S1 candidate `d50defe` (src/ and tests/ unchanged) |
| Specification | FR-13, FR-18 and NFR-6 moved to v2. Settlement requirements stay Future. |
| Acceptance suite | 71 cases expected and present: AC-1 to AC-53 unchanged, AC-54 to AC-71 new. S3 cases pending. |
| Factory changes | F1 only: self-test pinned to 71 cases |
| Gates | build, spec:validate (2 of 2), check:trace (24 requirements), factory:test (19 of 19) and factory:preflight (23 of 23) passed |
| Independent review | Reference oracle agrees 71 of 71. Independent check passes 53 of 53: allocation recomputed from the definition, 1304 reorderings, 128-bit bounds, 5 of 5 planted errors flagged, 11 of 11 mutants failed by S2 cases (`docs/qa/s2-independent-check.json`) |
| S1 candidate against B2 | REJECTED 55 of 71: all 53 earlier cases pass, 16 weighted cases fail with `INVALID_SCHEMA`, AC-69 and AC-70 pass (schema errors S1 already gives) |
| Evidence | `evidence/baselines/B2-d503244/readiness.json` |

## v2 slice S2 implementation run

| Item | Result |
|---|---|
| Run | `npm run factory:run -- --baseline d5032442aaaadd9e715e00b87f4ed2415f4e39fe --slice add-weighted-splitting`, run `2026-12-28T13-19-22-999Z`, exit 0, 147.9 s, 1 of 3 attempts |
| Candidate | `0f5c0846ca0000b4a29baaab900459c8a5824846` on `factory/2026-12-28T13-19-22-999Z` |
| acceptance-test | ACCEPTED, 71 of 71 expected, executed and passed (all 53 earlier cases included) |
| Unit tests | 41 of 41 passed. All 31 earlier tests kept, no line deleted or changed, 10 added (`unit-test-comparison.json`) |
| Codex review | APPROVED, 0 blocking. 1 medium finding: input over 2 GiB is not answered with `INVALID_JSON` (known limitation KL-1, unchanged since v1) |
| Evidence | `evidence/runs/2026-12-28T13-19-22-999Z.json`, `evidence/0f5c0846ca0000b4a29baaab900459c8a5824846/` |

## v2 slice S3 baseline B3

| Item | Result |
|---|---|
| Baseline | `fb8c8f8220e48f50db2f915c78e3ed343d7f358f` (slice `add-settlement`), built on the accepted S2 candidate `0f5c084` (src/ and tests/ unchanged) |
| Specification | FR-12 and FR-19 to FR-21 moved to v2; FR-1, FR-10, NFR-5, NFR-7 and BC-2 revised. No Future requirement left. The graphical interface stays out of scope. |
| Acceptance suite | 84 cases expected and present: AC-1 to AC-71 unchanged, AC-72 to AC-83 approved settlement cases, AC-84 regression case for the validation order (unknown split participant before invalid weight) |
| Factory changes | F1 only: self-test pinned to 84 cases |
| Gates | build, spec:validate (2 of 2), check:trace (28 requirements), factory:test (19 of 19) and factory:preflight (23 of 23) passed |
| Independent review | Reference oracle agrees 84 of 84. Independent check passes 50 of 50: settlement invariants and verifier F2 on every expected settlement, recomputation from the input, 5226 reorderings, 5 of 5 planted errors flagged, 11 of 11 mutants failed (`docs/qa/s3-independent-check.json`) |
| S2 candidate against B3 | REJECTED 73 of 84: all 71 earlier cases pass; 11 settle cases fail with `INVALID_SCHEMA`; AC-81 and AC-84 pass |
| Evidence | `evidence/baselines/B3-fb8c8f8/readiness.json` |

## v2 slice S3 implementation run

| Item | Result |
|---|---|
| Run | `npm run factory:run -- --baseline fb8c8f8220e48f50db2f915c78e3ed343d7f358f --slice add-settlement`, run `2026-12-28T13-30-56-520Z`, exit 0, 115.1 s, 1 of 3 attempts |
| Candidate | `881ccfff8ba0c3d650ff4a040b7fbe4a52b3306b` on `factory/2026-12-28T13-30-56-520Z` |
| acceptance-test | ACCEPTED, 84 of 84 expected, executed and passed (all 71 earlier cases and regression case AC-84 included) |
| Unit tests | 52 of 52 passed. All 41 earlier tests kept, no line deleted or changed, 11 added (new file `SettlerTests.cs`) |
| Codex review | APPROVED, 0 findings |
| Evidence | `evidence/runs/2026-12-28T13-30-56-520Z.json`, `evidence/881ccfff8ba0c3d650ff4a040b7fbe4a52b3306b/` |

## v2.0.0 release

| Item | Result |
|---|---|
| Release commit | `c902339bb6b81be3302040f0ddd798160d945163`, application code identical to the accepted S3 candidate `881ccff` |
| Regression | B3 verifier on the release commit: ACCEPTED, 84 of 84. Sandboxed unit tests: 52 of 52. AC-1 to AC-35 identical to `v1.0.0` |
| Tests kept | No acceptance case or unit test removed or changed since v1 |
| Specification | `spec:validate` 4 of 4; `check:trace --release` 28 requirements, 0 failures, 0 warnings; change archived as `openspec/changes/archive/2026-12-28-add-flexible-splits-and-settlement` |
| Known limitations | KL-1 (`docs/known-limitations.md`) |
| Privacy audit | `docs/qa/privacy-audit-v2.0.0.md`: no secrets; two open items in history (P-1 old preflight files, P-2 commit metadata) |
| Evidence | `evidence/release/v2.0.0/release.json`, `evidence/release/v2.0.0/final/`, `docs/release-notes-v2.0.0.md` |
| Open human items | Publication decision (see the privacy audit and `docs/submission/publication-plan.md`). v1 final delivery was approved on 2026-12-28. |

## Web UI initiative (deferred)

| Item | Result |
|---|---|
| Proposal | `openspec/changes/add-web-interface` on branch `web-ui-planning`, approved with W1 to W8 and F4 to F10. Not archived. |
| Baseline WB1 `d8688e6` | 98 cases (84 console, 14 API). Readiness: `evidence/baselines/WB1-d8688e6/readiness.json` |
| Run 1 `2026-12-28T14-47-55-208Z` | ATTEMPTS_EXHAUSTED, 730 s. Candidates `6fe49e8` (unit test failed), `670e19d` and `2c4d3d5` (blocking review findings). Evidence `f258d46`. |
| Baseline WB1′ `94668d7` | 101 cases (API-15 to API-17 added). The run 1 candidates fail the new cases for the intended reasons. Readiness: `evidence/baselines/WB1prime-94668d7/readiness.json` |
| Run 2 `2026-12-28T15-37-28-391Z` | ATTEMPTS_EXHAUSTED, 666 s. Candidates `4e5ea4e`, `87d0bb3`, `ab3ed7e`: 101/101 acceptance and all unit tests, blocking review findings each time. Evidence `1fffd56`. |
| Status | Deferred. Unresolved findings WF-1 to WF-5 in `docs/web-ui-deferred.md`. |
