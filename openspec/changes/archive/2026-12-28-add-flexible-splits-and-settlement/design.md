# Design: Flexible splits and settlement (Expense Splitter v2)

## 1. Context: the accepted v1 implementation

Candidate `4e7cce8` (accepted on attempt 1: 35 of 35 acceptance cases, 22 of 22 unit tests, Codex APPROVED) has this structure:

| File | Role | Affected by v2 |
|---|---|---|
| `Program.cs` | Opens the standard streams and calls `App.Run`. | No |
| `App.cs` | Rejects arguments, reads standard input, maps `InputException` to exit code 2. | No, apart from wiring |
| `InputParser.cs` | Validation steps 2–4. `ReadObject(element, path, names...)` requires exactly the named properties. All structure is checked before any integer is converted, so range errors come after schema errors. | **Yes.** It must accept optional properties (`settle`, `split`), a `split` whose `type` decides which properties it must have, and new integers in the range-check order. |
| `Models.cs` | `Expense(PayerId, Amount)`, `SplitInput`, `ParticipantResult`, `SplitResult`. | **Yes.** An expense gains an optional split, and the input and result gain settlement data. |
| `Splitter.cs` | Validation steps 5–7, then one equal split of the combined total with `Math.DivRem`. | **Yes.** Pool the expenses without a split, allocate each split expense, add the split checks, then settle. |
| `OutputWriter.cs` | Compact JSON with fixed property order, then a line feed. | **Yes.** Writes `settlements` only when requested. |
| `InputException.cs` | Ten error codes. | **Yes.** Five new codes. |

The v1 unit tests (`AppTests.cs`, `SplitterTests.cs`) assert v1 behavior that v2 keeps, so they stay valid. None of them uses the property names `split` or `settle`.

### 1.1 Affected contracts and business rules

| Contract or rule in `docs/requirements.md` | v1 | v2 change |
|---|---|---|
| §6.1 Invocation: no arguments (AC-33) | Any argument is rejected. | **Unchanged.** Options go in the input, never in arguments. |
| §6.2 Input: exactly `participants` and `expenses`; an expense has exactly `payerId` and `amount`. Unknown properties are rejected (AC-23). | Closed schema. | Grows by two optional properties: root `settle` and expense `split`. Every other unknown property is still rejected. |
| §6.3 Output: "contains exactly the properties shown" (AC-1–13 compare the whole output). | `total`, `participants`. | Unchanged unless `settle` is `true`, which adds `settlements`. |
| §6.4 Error document | `{error:{code,message}}`, exit code 2 | Unchanged. New codes only. |
| §6.5 Validation order | Steps 1–7 | Step 3 covers the new structure. Step 4 adds the new integers. Step 7 adds split checks after the existing per-expense checks. |
| Rule 6 Equal split "applied once to `total`" (AC-6) | One pooled split | Applied once to the **combined amount of the expenses without a split** (the group pool). Equal to v1 when no expense has a split. |
| Rule 7 Balance = paid − share | — | Unchanged. A participant's share is now their pool share plus their portions of split expenses. |
| Rule 8 Invariants | Shares and paid amounts sum to the total; balances sum to 0. | Unchanged. Each split expense's portions also sum to its amount. Applied transfers bring every balance to zero. |
| BC-1 "one equal split of the combined total" | — | Revised: one group, one currency, an equal pool plus per-expense splits. |
| BC-2 "settlement transfers … out of scope" | — | Revised: settlement transfers move into scope. |
| FR-12, FR-13 (Future) | — | Become v2 requirements. |

## 2. Goals and non-goals

**Goals:** expense-specific participants, equal and weighted splits, deterministic exact allocation, opt-in deterministic settlement, full v1 compatibility, independent acceptance tests.

**Non-goals:** the minimum number of transfers, percentages or fixed-amount splits, payer-specific settlement preferences, persistence, currencies, a graphical interface, and changes to the factory design.

## 3. Requirements (to be merged into `docs/requirements.md`)

Phase `v2` rows are checked by `npm run check:trace` exactly like the v1 rows, because the check treats every phase except `Future` as active.

### 3.1 Functional requirements

| ID | Phase | Area | Description | Verification |
|---|---|---|---|---|
| FR-1 | MVP → **modified** | Input | Accept a list of participant IDs, a list of expenses (each with a payer ID, an amount and an optional split), and an optional settlement request. | acceptance-test |
| FR-3 | MVP → **modified** | Calculation | Split the combined total of the expenses without a split equally across all participants using integer minor units. | acceptance-test |
| FR-10 | MVP → **modified** | Output | Write the result in the defined output contract, with participants in ascending ID order, and with settlements only when requested. | acceptance-test |
| FR-12 | Future → **v2** | Settlement | When the input requests settlement, output the transfers that settle all balances. | acceptance-test |
| FR-13 | Future → **v2** | Calculation | Split an expense among listed participants in proportion to positive integer weights. | acceptance-test |
| FR-14 | v2 | Calculation | Allow an expense to be shared equally by a listed subset of the group. | acceptance-test |
| FR-15 | v2 | Calculation | Apply an expense without a split to the entire group, pooled with the other expenses without a split. | acceptance-test |
| FR-16 | v2 | Calculation | Allocate each split expense on its own: each listed participant receives `floor(amount × weight / totalWeight)`. The remaining units go one each by largest remainder, with ties broken by ascending ID, so the portions add up to exactly the expense amount. | acceptance-test |
| FR-17 | v2 | Validation | Reject an empty split, a split participant who is not in the group, and a participant listed more than once in one split. | acceptance-test |
| FR-18 | v2 | Validation | Reject weights below 1 and a split whose weights add up to more than the signed 64-bit maximum. | acceptance-test |
| FR-19 | v2 | Settlement | Produce transfers by the defined matching: only from a participant with a negative balance to one with a positive balance, each amount at least 1, no participant with a zero balance, no repeated pair, at most (number of non-zero balances − 1) transfers, ordered by payer ID and then recipient ID. | acceptance-test |
| FR-20 | v2 | Invariant | Applying all transfers brings every participant's balance to zero. | acceptance-test |
| FR-21 | v2 | Output | Include `settlements` only when `settle` is `true`. Otherwise the output has exactly the v1 properties. | acceptance-test |

FR-2, FR-4 to FR-9 and FR-11 are unchanged. FR-4 keeps governing the group pool.

### 3.2 Non-functional requirements

| ID | Phase | Category | Description | Verification |
|---|---|---|---|---|
| NFR-5 | v2 | Determinism | Reordering participants, expenses or the entries of a split does not change a successful result, including settlements. | acceptance-test |
| NFR-6 | v2 | Numeric safety | Weighted allocation uses exact integer arithmetic. Intermediate products never overflow, and floating-point or decimal types are not used. | acceptance-test |
| NFR-7 | v2 | Compatibility | Every input valid in v1 produces byte-identical output. Every input v1 rejects, unless it uses `split` or `settle`, is rejected with the same code. | acceptance-test |

NFR-1 to NFR-4 and TC-1 to TC-4 are unchanged. 128-bit integer types from the .NET base class library (`Int128` or `BigInteger`) meet TC-2 and TC-4.

## 4. Extended JSON interface

### 4.1 Input

```json
{
  "participants": [1, 2, 3, 4],
  "expenses": [
    { "payerId": 1, "amount": 1003 },
    { "payerId": 2, "amount": 200, "split": { "type": "equal", "participants": [3, 4] } },
    { "payerId": 3, "amount": 101, "split": { "type": "weighted",
        "weights": [ { "participantId": 1, "weight": 3 }, { "participantId": 2, "weight": 1 } ] } }
  ],
  "settle": true
}
```

| Field | Type | Rule |
|---|---|---|
| `participants`, `expenses`, `payerId`, `amount` | as in v1 | Unchanged |
| `settle` | boolean | Optional. Default `false`. Must be JSON `true` or `false`. |
| `expenses[].split` | object | Optional. If absent, the expense belongs to the group pool. |
| `split.type` | string | Required. `"equal"` or `"weighted"`. Any other value is a schema error. |
| `split.participants` | array of integers | Required when `type` is `"equal"`, otherwise not allowed. |
| `split.weights` | array of objects | Required when `type` is `"weighted"`, otherwise not allowed. |
| `weights[].participantId` | integer | Required. |
| `weights[].weight` | integer | Required. |

The v1 rules for integers, case-sensitive names, unknown properties and repeated properties apply to the new objects too. Property order inside an object is not significant: `type` may come after `participants`. The payer does not need to be listed in the split.

### 4.2 Successful output

As in v1. When `settle` is `true`, `settlements` follows `participants`:

```json
{
  "total": 1304,
  "participants": [
    { "id": 1, "paid": 1003, "share": 327, "balance": 676 },
    { "id": 2, "paid": 200, "share": 276, "balance": -76 },
    { "id": 3, "paid": 101, "share": 351, "balance": -250 },
    { "id": 4, "paid": 0, "share": 350, "balance": -350 }
  ],
  "settlements": [
    { "from": 2, "to": 1, "amount": 76 },
    { "from": 3, "to": 1, "amount": 250 },
    { "from": 4, "to": 1, "amount": 350 }
  ]
}
```

`settlements` is `[]` when every balance is zero. A transfer means `from` pays `amount` to `to`.

### 4.3 Validation order (replaces §6.5)

| Step | Check | Code |
|---|---|---|
| 1 | Any command-line argument is present | `INVALID_ARGUMENTS` |
| 2 | Empty input, invalid UTF-8, invalid JSON, or content after the document | `INVALID_JSON` |
| 3 | The structure in §4.1 is violated, including a bad `settle`, a `split` that is not an object, an unknown `type`, properties that don't match the `type`, or unknown, missing or repeated properties | `INVALID_SCHEMA` |
| 4 | An integer outside the signed 64-bit range. Participants first. Then for each expense: `payerId`, `amount`, then the split entries in order (`participants[i]`, or `participantId` followed by `weight`) | `OUT_OF_RANGE` |
| 5 | `participants` is empty | `NO_PARTICIPANTS` |
| 6 | For each participant: ID below 1, then a duplicate ID | `INVALID_PARTICIPANT_ID`, `DUPLICATE_PARTICIPANT` |
| 7 | For each expense in input order: payer not registered, amount below 1, total overflow (all unchanged); then, if it has a split: the split is empty; then for each entry in order: not a group participant, already listed in this split, weight below 1, running weight sum above the signed 64-bit maximum | `UNKNOWN_PAYER`, `NON_POSITIVE_EXPENSE`, `TOTAL_OVERFLOW`, `EMPTY_SPLIT`, `UNKNOWN_SPLIT_PARTICIPANT`, `DUPLICATE_SPLIT_PARTICIPANT`, `INVALID_WEIGHT`, `WEIGHT_OVERFLOW` |

`settle` doesn't change validation: invalid input is rejected whether or not settlement was requested.

## 5. Calculation rules

1. **Total and paid** are as in v1, summed over all expenses.
2. **Group pool.** `pool` is the sum of the amounts of the expenses without a split. Split it once over all participants with v1 rule 6 (FR-3, FR-4).
3. **Split expenses** (FR-16). For an expense with amount `A` and entries `(id_i, w_i)`, where an `equal` split uses `w_i = 1`:
   - `W = Σ w_i`
   - `portion_i = floor(A × w_i / W)`, computed exactly with 128-bit or arbitrary-precision integers (NFR-6)
   - `r = A − Σ portion_i`, so `0 ≤ r < number of entries`
   - Sort the entries by `(A × w_i) mod W` descending, then by ID ascending, and add 1 to the first `r` portions.
   - With equal weights this gives the v1 remainder rule: the lowest IDs get the extra units.
4. **Share** is the participant's pool share plus the sum of their portions. **Balance** is paid minus share.
5. **Settlement** (FR-12, FR-19, FR-20), only when `settle` is `true`:
   - Debtors are the participants with a negative balance, in ascending ID order. Each owes −balance.
   - Creditors are the participants with a positive balance, in ascending ID order. Each is owed their balance.
   - Repeat while both lists are non-empty: take the first debtor `d` and the first creditor `c`, transfer `m = min(owes_d, owed_c)` from `d` to `c`, reduce both by `m`, and remove whichever reaches zero (or both).
   - Output the transfers in the order they were produced. This is ascending by `from`, then by `to`.
   - Each step clears at least one participant, so there are at most (number of non-zero balances − 1) transfers.

## 6. Backward compatibility strategy

- **Additive, opt-in contract.** No version field and no new arguments. The old schema is a strict subset of the new one.
- **Same bytes.** With no `split` and no `settle`, the calculation is exactly the v1 rule on the pool (the whole total), and the output has the same properties in the same order.
- **Same errors.** The validation order keeps every v1 step and its relative order. New checks run only on the new properties and come after the v1 checks of the same expense.
- **Proof:** AC-1 to AC-35 run unchanged on every v2 candidate. AC-39, AC-47 and AC-80 add explicit regression checks: an explicit full-group split equals v1, unknown properties are still rejected, and `settle: false` equals the v1 output. Each slice's factory run repeats every earlier case.
- **Kept v1 assets:** the v1 code (`4e7cce8`), its run record and evidence under `evidence/`, and baseline `4015027` are kept in Git. v2 starts from the v1 code instead of replacing it.

## 7. Decisions

| # | Decision | Alternatives considered | Reason |
|---|---|---|---|
| D1 | Settlement is opt-in through root `settle: true`. | A command-line flag (breaks AC-33). Always adding `settlements` (breaks AC-1–13's whole-output comparison). A `version` field. | It is the only option that leaves every v1 case unchanged, and it needs no version handling. |
| D2 | `split` is an object with a `type` discriminator. | Flat `participants` and `weights` fields on the expense. | Removes ambiguous combinations and can grow later, for example to percentages. |
| D3 | **Expenses without a split are pooled (v1 rule). Each split expense is allocated on its own.** | (a) Allocate every expense on its own: breaks AC-6 and NFR-7. (b) Pool expenses that have the same normalized split: less rounding bias, but no exact per-expense allocation. | Meets "preserve the exact total of each expense" and keeps v1 unchanged. Consequence: listing the whole group explicitly is not the same as omitting `split` when there are several expenses (AC-38 against AC-6). **Approved.** Documented as business rule 11 in `docs/requirements.md`. |
| D4 | Largest-remainder rounding, ties by ascending ID. | Give remainders to the lowest IDs regardless of fractions. | Fairer for weights, and the same as the v1 rule for equal weights (AC-57). |
| D5 | A weight of 0 is rejected (`INVALID_WEIGHT`). | Treat 0 as excluded. | One way to exclude someone (leave them out) and simpler validation. |
| D6 | Exact 128-bit arithmetic; the weight sum is capped at the signed 64-bit maximum. | A cap on individual weights. | `A × w < 2^126` always fits. Gives a clear error for absurd weight totals. |
| D7 | Greedy matching by ascending ID. | Largest amounts first. Minimum number of transfers (NP-hard, excluded by the brief). | Simplest fully specified deterministic rule that can be checked by hand, and it meets the bound of non-zero balances − 1. |
| D8 | Settlement uses the final rounded balances. | — | Transfers always settle exactly (FR-20). |

## 8. Implementation slices (dependency-ordered)

See `tasks.md`. Slices run one after another through the unchanged factory. Each slice has its own baseline commit and approval, and each run repeats all earlier acceptance cases.

| Slice | Capability | Depends on | Requirements | New cases | Complexity |
|---|---|---|---|---|---|
| S1 `add-expense-scope` | expense-scope, plus the contract extension | v1 | FR-1, FR-3, FR-14–FR-17, NFR-5, NFR-7 | AC-36–AC-53 (18) | **Medium–high.** The parser must handle optional properties, the `type`-dependent structure and the new range-check order; plus a new allocator and 3 error codes. About 150–220 lines of application code. |
| S2 `add-weighted-splitting` | weighted-splitting | S1 (allocator, split parsing) | FR-13, FR-18, NFR-6 | AC-54–AC-71 (18) | **Medium.** Weights parsing, 128-bit allocation, 2 error codes. About 60–100 lines. |
| S3 `add-settlement` | settlement | S1 (the `settle` property and output path). Uses S2 results but doesn't depend on S2 code. | FR-10, FR-12, FR-19–FR-21 | AC-72–AC-83 (12) | **Low.** About 50–80 lines. |

Expected factory time per slice is 3–15 minutes. The worst case is 3 attempts × (15-minute maker limit + about 1 minute of sandboxed verification + up to 10 minutes of review).

## 9. Factory impact (no redesign)

| # | Change | Kind | Why |
|---|---|---|---|
| F1 | Expected suite size. `acceptance/cases.json` declares `expectedCaseCount` (53, then 71, then 84: the 83 approved cases plus regression case AC-84, added in B3). The verifier refuses a suite that isn't exactly `AC-1`–`AC-<n>`, and accepts only when all n cases ran. The self-test in `factory/factory.test.mjs` pins the slice's count. | **Approved.** | Missing or skipped cases fail verification. |
| F2 | `factory/verify.mjs` `checkCase`: when the output has `settlements`, also check that every transfer goes between listed participants, `from ≠ to`, `amount ≥ 1`, and that applying all transfers brings every balance to zero. | **Approved.** | An independent invariant check, like the existing balance-sum check. It catches a wrong expected value as well as a wrong candidate. |
| F3 | `factory/run.mjs` writes `Slice: add-expense-splitting` into every candidate commit message. Add an optional `--slice <name>` argument; the default stays the same. | **Approved.** | Without it, v2 candidate commits carry the wrong slice name in Git history. The evidence still names the right baseline. |

Not changed: the Docker sandbox and pinned images, maker tool restrictions, the Codex read-only review and the blocking severities, `MAX_ATTEMPTS = 3`, timeouts, protected paths and integrity checks. Each changed baseline gets `npm run factory:test` and `npm run factory:preflight` again before approval.

## 10. Risks and trade-offs

| # | Risk | Likelihood / impact | Mitigation |
|---|---|---|---|
| R1 | The rounding semantics (D3) don't match what the product owner expects. | Medium / high | Explicit decision in this proposal. AC-38 documents the behavior. |
| R2 | The validation order is complex, so the maker gets it wrong and uses up attempts. | Medium / medium | An explicit order table, 9 order-specific cases (AC-49–53, AC-71, AC-82), failure summaries fed back, and smaller slices. |
| R3 | A mistake in an expected value makes the factory reject correct code. | Low / high | Values were worked out by hand and cross-checked with an independent reference model in the scratchpad (not shipped). The self-test checks invariants on expected outputs. F2 adds settlement invariants. |
| R4 | The maker rewrites the parser and breaks v1 edge cases (lone surrogates, deep nesting, invalid UTF-8). | Medium / high | AC-18–35 and the v1 unit tests run on every candidate. Codex reviews the whole source. |
| R5 | The maker deletes or weakens v1 unit tests. The factory imports the maker's directory as it is. | Low / medium | Report the unit test count and names against v1 (22) in the slice evidence and flag any drop at approval. Not enforced automatically without a factory change. |
| R6 | Codex reports specification ambiguities as high-severity findings. | Medium / medium | Precise rules in `requirements.md` (algorithms included), since the reviewer sees only that file and the sources. |
| R7 | The settlement transfers look unintuitive (not the minimum). | Low / low | The brief says a minimum is not required. Documented in D7. |
| R8 | Three slices mean three baselines and three approvals. | Certain / low | Alternative: one baseline and one run for all of v2 (fewer approvals, larger single risk). |
| R9 | Carried over: the v1 medium finding that input over 2 GiB crashes instead of returning `INVALID_JSON`. | Low / low | Out of scope unless it is added as an NFR. Tracked as a known issue. |
| R10 | v1 plan stage 4 (demonstrating the rounding defect) and v1 delivery approval are still pending. | — | Human decision whether to finish them before S1. They don't block v2. |
