# Tasks: Flexible splits and settlement

Dependency order: 0 → 1 → 2 → 3 → 4. Each slice is one factory run on its own baseline. Application code is written only by Claude Code through `npm run factory:run`. Tasks marked (human) need explicit approval.

## 0. Approval and v1 preservation

- [ ] 0.1 (human) Approve this proposal, including decision D3 (pooling versus per-expense rounding), the slice plan (three runs or one), and factory changes F1, F2 and F3.
- [ ] 0.2 (human) Decide whether v1 plan stage 4 (demonstrating the defect) and v1 delivery approval happen before slice S1.
- [ ] 0.3 Keep v1: tag `expense-splitter-v1` at `4e7cce8`, and commit the v1 run record and evidence under `evidence/` without changing them.

## 1. Slice S1: expense scope (depends on 0)

- [ ] 1.1 Create baseline B1 from `4e7cce8`:
  - Update `docs/requirements.md`: FR-1, FR-3 and FR-10 reworded; FR-14 to FR-17, NFR-5 and NFR-7 as `v2`; FR-12, FR-13, FR-18 to FR-21 and NFR-6 stay `Future`.
  - Add the `split` (equal only), validation order and calculation rules to the specification.
  - Add AC-36 to AC-53 to `acceptance/cases.json`. Update `docs/mvp-capability-plan.md`.
  - Make F1, plus F2 and F3 if approved.
- [ ] 1.2 Run `npm run spec:validate`, `npm run check:trace`, `npm run factory:test` and `npm run factory:preflight`. Run `acceptance-test` on `4e7cce8` against B1: AC-1 to AC-35 pass and AC-36 to AC-53 fail, which shows the new cases are effective.
- [ ] 1.3 (human) Approve B1 and start implementation.
- [ ] 1.4 Run `npm run factory:run -- --baseline <B1>`. Record the verdict, commands, exit codes, durations, candidate SHAs, test results, review findings and unit test count compared with v1.

## 2. Slice S2: weighted splitting (depends on 1)

- [ ] 2.1 Create baseline B2 from the accepted S1 candidate:
  - Move FR-13, FR-18 and NFR-6 to `v2`.
  - Allow the `weighted` split type in the specification.
  - Add AC-54 to AC-71 and update F1 to AC-1 to AC-71.
- [ ] 2.2 Run the same checks as 1.2. The S1 candidate must pass AC-1 to AC-53 and fail the new weighted cases.
- [ ] 2.3 (human) Approve B2.
- [ ] 2.4 Run `npm run factory:run -- --baseline <B2>` and record the evidence.

## 3. Slice S3: settlement (depends on 1; built on 2)

- [ ] 3.1 Create baseline B3 from the accepted S2 candidate:
  - Move FR-12 and FR-19 to FR-21 to `v2`.
  - Revise BC-2.
  - Add AC-72 to AC-83 and update F1 to AC-1 to AC-83.
- [ ] 3.2 Run the same checks as 1.2. The S2 candidate must pass AC-1 to AC-71 and fail the settlement cases.
- [ ] 3.3 (human) Approve B3.
- [ ] 3.4 Run `npm run factory:run -- --baseline <B3>` and record the evidence.

## 4. Regression, archive and delivery (depends on 3)

- [ ] 4.1 Run `acceptance-test` on the final candidate against B3 (all 83 cases) and confirm the AC-1 to AC-35 results match v1.
- [ ] 4.2 Run `openspec archive add-flexible-splits-and-settlement` to merge the deltas into `openspec/specs/`. Then run `npm run check:trace -- --release` with no active changes.
- [ ] 4.3 Update `docs/current-state.md` with the evidence paths for each slice.
- [ ] 4.4 (human) Approve final delivery of v2.
