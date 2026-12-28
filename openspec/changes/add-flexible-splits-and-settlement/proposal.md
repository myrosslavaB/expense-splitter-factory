# Proposal: Flexible splits and settlement (Expense Splitter v2)

Status: Approved 2026-12-28. Decisions: D3 approved as proposed, three slices, factory changes F1 to F3.
Date: 2026-12-28
Base: accepted v1 candidate `4e7cce8d199ceee9ce3c9fdc1b06d8284bb64f3d` (factory baseline `4015027`)

## Why

Version 1 splits every expense equally across the whole group, and it can't say who should pay whom. Real groups share some expenses among only some members, split others unequally, and need a short list of payments to settle up. Version 2 adds these capabilities and keeps every v1 input and output unchanged.

## What Changes

- **Expense-specific participants.** An expense may carry an optional `split` that lists the participants who share it. An expense without `split` still applies to the entire group under the v1 rule.
- **Weighted splitting.** A `split` is either `equal` (a list of participant IDs) or `weighted` (participant IDs with positive integer weights). Each split expense is allocated on its own in integer minor units. A defined largest-remainder rule makes the portions add up to exactly the expense amount.
- **Settlement.** When the input sets `"settle": true`, the output gains a `settlements` list of transfers. The list is produced by a defined deterministic matching and brings every balance to zero.
- **Validation.** Five new error codes: `EMPTY_SPLIT`, `UNKNOWN_SPLIT_PARTICIPANT`, `DUPLICATE_SPLIT_PARTICIPANT`, `INVALID_WEIGHT`, `WEIGHT_OVERFLOW`. They are added at the end of the existing validation order. Structural problems in the new properties are reported as `INVALID_SCHEMA`.
- **Backward compatibility (no breaking change).** The contract only grows, and the new features are opt-in. Every input valid in v1 produces byte-identical v1 output. Every input v1 rejects is still rejected with the same code, except inputs that use the two new property names (`split` on an expense, `settle` at the root). There are still no command-line arguments, so AC-33 is unchanged.
- **Requirements.** FR-12 and FR-13 move from Future to v2. FR-14 to FR-21 and NFR-5 to NFR-7 are new. FR-1, FR-3 and FR-10 are reworded. BC-1 and BC-2 are revised.
- **Acceptance.** AC-1 to AC-35 stay byte-for-byte unchanged. AC-36 to AC-83 are added as independent black-box cases covering the new capabilities, edge cases, validation order and regression.

## Capabilities

### New Capabilities

- `expense-scope`: which participants share an expense, how a split expense is allocated exactly, and how split membership is validated.
- `weighted-splitting`: integer weights on a split, weight validation, and exact arithmetic for weighted allocation.
- `settlement`: opt-in settlement transfers, the transfer rules, and the settlement invariant.

### Modified Capabilities

- `expense-splitting`: the input contract gains optional properties (FR-1). The equal split applies to the combined total of the expenses without a split (FR-3). The output contract gains an optional `settlements` list (FR-10). New requirements cover determinism (NFR-5) and backward compatibility (NFR-7).

## Impact

- **Application** (`src/ExpenseSplitter/`): the input parser, models, splitter, output writer and error codes. The work is done by Claude Code through the factory, not by hand.
- **Unit tests** (`tests/ExpenseSplitter.Tests/`): new tests written by the maker. The v1 tests stay.
- **Specification:** `docs/requirements.md`, `docs/mvp-capability-plan.md` and this change's delta specs.
- **Acceptance suite:** `acceptance/cases.json` grows from 35 to 84 cases (83 approved here plus regression case AC-84, added in baseline B3). None of the existing cases change.
- **Factory:** no redesign. One required change: the self-test in `factory/factory.test.mjs` that expects exactly AC-1 to AC-35. Two optional changes are listed in `design.md` §9. The Docker sandbox, maker restrictions, Codex review, attempt limit, timeouts and integrity checks stay as they are.
- **Out of scope:** persistence, currencies, a graphical interface, a minimum number of transfers, and the v1 medium review finding about input larger than 2 GiB (`design.md` §10).
