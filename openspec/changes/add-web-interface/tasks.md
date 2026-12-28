# Tasks: Local web interface

Dependency order: 0 → 1 → 2 → 3. Each slice is one factory run on its own baseline. Application code is written only by Claude Code through `npm run factory:run`. Tasks marked (human) need explicit approval.

## 0. Approval

- [x] 0.1 (human) Approve this proposal, including decisions W1 to W8 and factory changes F4 to F10.

## 1. Slice W-S1: web adapter (depends on 0)

- [x] 1.1 Create baseline WB1 from `v2.0.0`:
  - Add §9 Web interface to `docs/requirements.md`: FR-22, FR-30, NFR-8, NFR-9, NFR-12 and TC-5 active; FR-23 to FR-29, FR-31, NFR-10 and NFR-11 as `Future`.
  - Add `src/ExpenseSplitter.Web/ExpenseSplitter.Web.csproj` (fixed), the test project reference and the solution entry.
  - Add `acceptance/web/suite.json` (`expectedCaseCount` 14) and the Playwright specs for API-1 to API-14. `acceptance/cases.json` stays at 84 cases, unchanged.
  - Make F4 to F10; pin the Playwright image and `@playwright/test`.
  - Update `docs/mvp-capability-plan.md`, `docs/factory-requirements.md`, `docs/factory-plan.md` and the README prerequisites.
- [x] 1.2 Run `npm run build`, `npm run spec:validate`, `npm run check:trace`, `npm run factory:test` and `npm run factory:preflight`. Check the expected results independently (API cases against the documented contract and against the v2.0.0 engine output). Run the verifier on `v2.0.0` against WB1: AC-1 to AC-84 pass; the web stage fails because there is no adapter. Confirm `src/ExpenseSplitter` in WB1 equals `v2.0.0`.
- [x] 1.3 (human) Approve WB1. Approved in advance: launch automatically when all readiness checks pass.

- [x] 1.4 Run `npm run factory:run -- --baseline <WB1> --slice add-web-adapter` and record the evidence. Result: run `2026-12-28T14-47-55-208Z`, ATTEMPTS_EXHAUSTED (candidates `6fe49e8`, `670e19d`, `2c4d3d5`, tags `w-s1-run1-attempt1..3`; blocking review findings on attempts 2 and 3). Evidence committed in `f258d46`.
- [x] 1.5 (human) Approve option 2: clarify section 9 (symbolic links, timeout termination, immediate 413, unit tests that need the engine) and prepare WB1′.
- [x] 1.6 Create baseline WB1′ from the attempt 3 candidate (not accepted): section 9 clarified, regression cases API-15 to API-17 (`expectedCaseCount` 17, 101 cases in total), symbolic-link fixture, reference adapter and planted-defect check, demonstration that the attempt 2 and 3 candidates fail the new cases.
- [x] 1.7 Run `npm run factory:run -- --baseline <WB1′> --slice add-web-adapter` with a fresh budget of three attempts and record the evidence. Result: run `2026-12-28T15-37-28-391Z`, ATTEMPTS_EXHAUSTED (candidates `4e5ea4e`, `87d0bb3`, `ab3ed7e`, tags `w-s1-run2-attempt1..3`; every candidate passed 101/101 and its unit tests, every review had blocking findings). Evidence committed in `1fffd56`.
- [x] 1.8 (human) Decision 2026-12-28: preserve the verdict, start no further run, defer the Web UI initiative and deliver `v2.0.0`. Open findings: `docs/web-ui-deferred.md`. Tasks 2 and 3 are not started.

## 2. Slice W-S2: web interface (depends on 1)

- [ ] 2.1 Create baseline WB2 from the accepted W-S1 candidate: move FR-23 to FR-29, FR-31, NFR-10 and NFR-11 to active; add UI-1 to UI-20 (`expectedCaseCount` 34); add the test contract to the specification.
- [ ] 2.2 Run the same checks as 1.2. The W-S1 candidate must pass AC-1 to AC-84 and API-1 to API-14 and fail the UI cases.
- [ ] 2.3 (human) Approve WB2.
- [ ] 2.4 Run `npm run factory:run -- --baseline <WB2> --slice add-web-interface` and record the evidence, including failure screenshots if any.

## 3. Regression, archive and delivery (depends on 2)

- [ ] 3.1 Run the console and web acceptance on the final candidate against WB2 (84 + 34 cases) and the unit tests; confirm the console outputs equal `v2.0.0`.
- [ ] 3.2 Run `openspec archive add-web-interface`, then `npm run check:trace -- --release`.
- [ ] 3.3 Update the README (how to start the web interface), `docs/current-state.md`, the capability plan and the release notes; privacy audit of the new history.
- [ ] 3.4 (human) Approve delivery of `v2.1.0`.
