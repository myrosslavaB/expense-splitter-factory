# Current State

Date: 2026-12-28
Stage: v1 complete (`v1.0.0`). v2 slice S1 baseline B1 `62daac3` prepared and preflighted. Waiting for approval to launch the S1 implementation.

## Approvals

- Product specification: approved.
- Implementation: approved (baseline `4015027`).
- v1 final delivery: pending.
- v2 proposal (`openspec/changes/add-flexible-splits-and-settlement`): approved (D3 per-expense rounding, three slices, F1 to F3).
- v2 S1 implementation on B1: pending.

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
