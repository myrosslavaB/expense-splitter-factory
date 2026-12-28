# Capability Plan

| Slice | Capability | Requirements | Acceptance cases (expected suite size) | Status |
|---|---|---|---|---|
| add-expense-splitting | expense-splitting | FR-1, FR-2, FR-3, FR-4, FR-5, FR-6, FR-7, FR-8, FR-9, FR-10, FR-11, NFR-1, NFR-2, NFR-3, NFR-4 | AC-1 to AC-35 (35) | Accepted, `v1.0.0` |
| add-expense-scope | expense-scope | FR-1, FR-3, FR-14, FR-15, FR-16, FR-17, NFR-5, NFR-7 | AC-36 to AC-53 (53) | Accepted, candidate `d50defe` (tag `v2-s1-accepted`) |
| add-weighted-splitting | weighted-splitting | FR-13, FR-18, NFR-6 | AC-54 to AC-71 (71) | Accepted, candidate `0f5c084` (tag `v2-s2-accepted`) |
| add-settlement | settlement | FR-10, FR-12, FR-19, FR-20, FR-21 | AC-72 to AC-84 (84) | Accepted, candidate `881ccff` (tag `v2-s3-accepted`) |
| add-web-adapter | web-adapter | FR-22, FR-30, NFR-8, NFR-9, NFR-12, TC-5 | AC-1 to AC-84 and API-1 to API-17 (101) | Deferred. Runs on WB1 and WB1′: ATTEMPTS_EXHAUSTED, no candidate accepted (`docs/web-ui-deferred.md`) |
| add-web-interface | web-interface | FR-23, FR-24, FR-25, FR-26, FR-27, FR-28, FR-29, FR-31, NFR-10, NFR-11 | AC-1 to AC-84, API-1 to API-17 and UI-1 to UI-20 (121) | Deferred (slice W-S2 not started) |

A slice is complete when `acceptance-test` accepts a candidate commit against the slice's baseline, and the suite contains exactly the expected number of cases. Every slice reruns all cases of the earlier slices. Cases of a later slice are added only in that slice's approved baseline. Until then they are kept in `openspec/changes/add-flexible-splits-and-settlement/acceptance-criteria.md`. AC-84 is a regression case for the S2 validation order, added in baseline B3.

All four slices are accepted and released together as `v2.0.0`. The final regression ran all 84 cases with the B3 verifier and all 52 unit tests (`evidence/release/v2.0.0/`).

The web slices belong to OpenSpec change `add-web-interface` (proposed release `v2.1.0`). Their cases run in a second suite, `acceptance/web/suite.json`, after the 84 console cases; the console suite is unchanged. The engine `src/ExpenseSplitter` is read-only for the maker in both web slices. Web cases of slice W-S2 are kept in `openspec/changes/add-web-interface/acceptance-criteria.md` until baseline WB2.

The Web UI initiative is deferred (2026-12-28). Both W-S1 runs ended with ATTEMPTS_EXHAUSTED and W-S2 was not started. The delivered product is `v2.0.0`. The unresolved findings and what a restart needs are in `docs/web-ui-deferred.md`.
