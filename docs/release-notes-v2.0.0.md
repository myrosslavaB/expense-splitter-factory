# Expense Splitter v2.0.0

Date: 2026-12-28. Previous release: `v1.0.0`.

## What's new

- **Expense-specific participants.** An expense can name the participants who share it, with `"split": {"type": "equal", "participants": [...]}`. Expenses without a split are still pooled and shared by the whole group, exactly as in v1.
- **Weighted splitting.** `"split": {"type": "weighted", "weights": [{"participantId": 1, "weight": 3}, ...]}` shares an expense in proportion to positive integer weights. Each split expense is rounded on its own by largest remainder, ties to the lower ID, with exact 128-bit arithmetic. Invalid weights are rejected with `INVALID_WEIGHT` or `WEIGHT_OVERFLOW`.
- **Settlement.** With `"settle": true` the output adds `settlements`: transfers from participants who owe to participants who are owed, matched in ascending ID order, that bring every balance to zero. The list is deterministic but not necessarily the shortest possible.
- **New error codes:** `EMPTY_SPLIT`, `UNKNOWN_SPLIT_PARTICIPANT`, `DUPLICATE_SPLIT_PARTICIPANT`, `INVALID_WEIGHT`, `WEIGHT_OVERFLOW`.

## Compatibility

Every input valid in v1 gives byte-identical output, and every input v1 rejects without using `split` or `settle` is rejected with the same code. The final regression confirms it: the 35 v1 cases give the same exit codes, standard output and error codes as `v1.0.0`.

## How it was built

Each slice was implemented by the factory (Claude Code as maker, Codex as read-only reviewer, Docker-sandboxed verification) on its own approved baseline. Every slice was accepted on its first attempt.

| Slice | Baseline | Candidate | Acceptance | Unit tests | Review |
|---|---|---|---|---|---|
| S1 add-expense-scope | B1 `62daac3` | `d50defe` | 53/53 | 31/31 | APPROVED, 0 findings |
| S2 add-weighted-splitting | B2 `d503244` | `0f5c084` | 71/71 | 41/41 | APPROVED, 1 medium (KL-1) |
| S3 add-settlement | B3 `fb8c8f8` | `881ccff` | 84/84 | 52/52 | APPROVED, 0 findings |

The acceptance suite grew from 35 to 84 cases: 83 approved cases plus regression case AC-84 (validation order of a weighted split entry). No acceptance case or unit test was removed or changed.

## Release verification

- `acceptance-test` with the B3 verifier: ACCEPTED, 84 of 84 expected, executed and passed.
- Unit tests in the sandbox: 52 of 52 passed.
- `spec:validate`: 4 specifications valid. `check:trace --release`: 28 requirements, 0 failures, 0 warnings, no active OpenSpec change.
- Evidence: `evidence/release/v2.0.0/`.

## Known limitations

- **KL-1:** standard input larger than about 2 GiB ends with an unhandled exception instead of `INVALID_JSON`. Unchanged since v1. See `docs/known-limitations.md`.
- Out of scope: persistence, currencies, a graphical interface, and the minimum number of settlement transfers.
