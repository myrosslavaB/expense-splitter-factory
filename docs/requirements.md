# Expense Splitter — Product Specification and Acceptance Criteria

Status: Approved. v1 (MVP) released as `v1.0.0`. v2 (slices S1 expense scope, S2 weighted splitting, S3 settlement) released as `v2.0.0`; OpenSpec change archived as `openspec/changes/archive/2026-12-28-add-flexible-splits-and-settlement`. Section 9 (local web interface, OpenSpec change `add-web-interface`) is approved; slice W-S1 (web adapter) is active, and the requirements marked `Future` in section 9 belong to slice W-S2.
Date: 2026-12-28

## 1. Overview

Expense Splitter is a .NET console application. It reads one JSON document that lists participants and the expenses they paid, splits the expenses, and writes each participant's balance as JSON. On request it also lists the transfers that settle the balances. An expense is shared by the whole group unless it lists the participants who share it, equally or by weight.

The application is a single stateless calculation. It has no storage, network access, user accounts, or currency conversion.

## 2. Functional requirements

The verification method `acceptance-test` is the black-box acceptance suite in `acceptance/`, run by `npm run acceptance-test`.

| ID | Phase | Area | Description | Verification |
|---|---|---|---|---|
| FR-1 | MVP | Input | Accept a list of participant IDs, a list of expenses (each with a payer ID, an amount, and an optional split), and an optional settlement request. | acceptance-test |
| FR-2 | MVP | Calculation | Calculate the total of all expenses. | acceptance-test |
| FR-3 | MVP | Calculation | Split the combined total of the expenses that have no split equally across all participants using integer minor units. | acceptance-test |
| FR-4 | MVP | Calculation | Distribute remainder units one each in ascending participant ID order, so the shares add up to the exact total. | acceptance-test |
| FR-5 | MVP | Calculation | Calculate each participant's balance as the amount paid minus that participant's share. | acceptance-test |
| FR-6 | MVP | Validation | Reject duplicate participant IDs. | acceptance-test |
| FR-7 | MVP | Validation | Reject an expense whose payer is not a registered participant. | acceptance-test |
| FR-8 | MVP | Validation | Reject an expense whose amount is zero or negative. | acceptance-test |
| FR-9 | MVP | Validation | Reject malformed input and input that violates the input contract. | acceptance-test |
| FR-10 | MVP | Output | Write the result in the defined output contract, with participants in ascending ID order, and with settlements only when requested. | acceptance-test |
| FR-11 | MVP | Invariant | Ensure the sum of all participant balances equals zero. | acceptance-test |
| FR-12 | v2 | Settlement | When the input requests settlement, output the transfers that settle all balances. | acceptance-test |
| FR-13 | v2 | Calculation | Split an expense among listed participants in proportion to positive integer weights. | acceptance-test |
| FR-14 | v2 | Calculation | Allow an expense to be shared equally by a listed subset of the group's participants. | acceptance-test |
| FR-15 | v2 | Calculation | Apply an expense without a split to the entire group, pooled with the other expenses without a split. | acceptance-test |
| FR-16 | v2 | Calculation | Allocate each split expense on its own: each listed participant receives `floor(amount × weight / total weight)`, where an equal split gives every listed participant weight 1 and a weighted split uses the given weights. The remaining units go one each by largest remainder, ties broken by ascending participant ID, so the portions add up to exactly the expense amount. | acceptance-test |
| FR-17 | v2 | Validation | Reject an empty split, a split participant who is not a registered participant, and a participant listed more than once in one split. | acceptance-test |
| FR-18 | v2 | Validation | Reject weights below 1 and a split whose weights add up to more than the signed 64-bit maximum. | acceptance-test |
| FR-19 | v2 | Settlement | Produce transfers by the defined matching (business rule 12): only from a participant with a negative balance to one with a positive balance, each amount at least 1, no participant with a zero balance, no repeated pair, at most (number of non-zero balances − 1) transfers, ordered by payer ID and then recipient ID. | acceptance-test |
| FR-20 | v2 | Invariant | Applying all transfers brings every participant's balance to zero. | acceptance-test |
| FR-21 | v2 | Output | Include `settlements` only when `settle` is `true`. Otherwise the output has exactly the v1 properties. | acceptance-test |

## 3. Non-functional requirements

| ID | Phase | Category | Description | Verification |
|---|---|---|---|---|
| NFR-1 | MVP | Determinism | The same input always produces byte-identical output. | acceptance-test |
| NFR-2 | MVP | Determinism | Reordering participants or expenses does not change a successful result. | acceptance-test |
| NFR-3 | MVP | Robustness | Invalid input ends with the defined error response and never with an unhandled exception. | acceptance-test |
| NFR-4 | MVP | Numeric safety | Monetary arithmetic never silently overflows. | acceptance-test |
| NFR-5 | v2 | Determinism | Reordering participants, expenses, the entries of a split, or the root properties does not change a successful result, including settlements. | acceptance-test |
| NFR-6 | v2 | Numeric safety | Weighted allocation uses exact integer arithmetic. Intermediate products never overflow, and floating-point or decimal types are not used. | acceptance-test |
| NFR-7 | v2 | Compatibility | Every input valid under the v1 contract produces byte-identical output, and every input the v1 contract rejects that doesn't use the `split` or `settle` property is rejected with the same error code. | acceptance-test |

## 4. Constraints

| ID | Description |
|---|---|
| TC-1 | The application is a .NET console application written in C#, targeting .NET 10. |
| TC-2 | All monetary values are signed 64-bit integers in minor units. Floating-point and decimal types are not used for money. Intermediate products in a split allocation may use the 128-bit integer types of the .NET base class library (`Int128` or `BigInteger`). |
| TC-3 | Input is read from standard input. Results go to standard output and errors go to standard error. |
| TC-4 | The application has no runtime dependencies outside the .NET base class library. |
| BC-1 | The application covers one group and one currency. Expenses without a split share one equal split of their combined total. Each expense with a split is split among its listed participants, equally or in proportion to their weights. |
| BC-2 | Persistence and multiple currencies are out of scope. The console program has no graphical interface; the local web interface in section 9 is a separate program that uses it. Settlement transfers are calculated only on request, by the rule in business rule 12; finding the minimum number of transfers is out of scope. |

## 5. Business rules

1. **Money.** Every amount is an integer number of minor units, such as cents. The application does not interpret a currency.
2. **Participants.** Each participant is identified by a positive integer ID. IDs are unique.
3. **Payers.** Every expense's `payerId` must be one of the participant IDs.
4. **Expenses.** Every expense amount must be greater than zero. One participant may pay several expenses. A participant may pay none. An expense may have a split (rule 9).
5. **Total.** `total` is the sum of all expense amounts.
6. **Equal split of the pool.** `pool` is the sum of the amounts of the expenses without a split. Without any split, `pool` equals `total`. The split is applied once to `pool`. With `n` participants:
   - `base = pool / n` using integer division
   - `remainder = pool % n`
   - Sort participants by ascending ID.
   - The first `remainder` participants receive `base + 1`.
   - Every other participant receives `base`.
   - These are the pool shares.
7. **Balance.** `paid` is the sum of the expenses that participant paid. `share` is the participant's pool share plus their portions of split expenses (rule 10). `balance = paid - share`.
   - A positive balance means the participant is owed that amount.
   - A negative balance means the participant owes that amount.
8. **Invariants.** The shares sum to `total`, the paid amounts sum to `total`, and the balances sum to zero. The portions of each split expense sum to that expense's amount. When settlements are output, applying all of them brings every balance to zero (rule 12).
9. **Split.** An expense may name the participants who share it. An equal split lists them in `split.participants`. A weighted split lists them in `split.weights`, each with a weight.
   - The list must not be empty.
   - Every listed ID must be a participant ID.
   - No ID may appear twice in the same split.
   - Every weight must be at least 1. A participant is left out of a split by not listing them, never by a weight of 0.
   - The weights of one split must add up to at most 9223372036854775807, the signed 64-bit maximum.
   - The payer doesn't have to be listed.
   - An expense without a split goes into the pool and is shared by the entire group (rule 6).
10. **Split allocation.** Each expense with a split is allocated on its own, never pooled. For amount `A` and listed participants with weights `w` (weight 1 each for an equal split, the given weights for a weighted split):
    - `W` is the sum of the weights.
    - Each listed participant's portion is `floor(A × w / W)`. The product `A × w` can exceed the signed 64-bit range, so it is computed exactly with 128-bit or arbitrary-precision integers (NFR-6). It is always below 2^126.
    - `r = A - sum of portions` is the number of remaining units.
    - Order the listed participants by `(A × w) mod W`, largest first, with ties in ascending ID order. The first `r` of them receive one extra unit each.
    - For an equal split, and for any split whose weights are all equal, this gives the extra units to the `r` listed participants with the lowest IDs.
    - Example: `A` = 100 with weights 1, 2 and 4 for participants 1, 2 and 3. `W` = 7. The portions are 14, 28 and 57, with `(A × w) mod W` = 2, 4 and 1. `r` = 1, so participant 2 receives the extra unit: 14, 29, 57 (AC-55).
11. **Explicit and omitted splits differ.** Expenses without a split are rounded once, together (rule 6). Expenses with a split are rounded one at a time (rule 10). So with more than one expense, listing the whole group in every split can give different shares than leaving `split` out. Example: two expenses of 1 between participants 1 and 2. With `split` omitted, the shares are 1 and 1 (AC-6). With both expenses listing both participants, they are 2 and 0, because each expense gives its remaining unit to participant 1 (AC-38). Both results are correct under this specification. Either way, the total of each split expense, and of the pool, is preserved exactly.
12. **Settlement.** Only when the input has `"settle": true`. Settlement uses the final balances from rule 7.
    - Debtors are the participants with a negative balance, in ascending ID order. Each owes `-balance`.
    - Creditors are the participants with a positive balance, in ascending ID order. Each is owed `balance`.
    - While both lists are non-empty: take the first debtor `d` and the first creditor `c`. Record a transfer of `m = min(owed by d, owed to c)` from `d` to `c`. Reduce both outstanding amounts by `m` and remove whichever reaches zero (or both).
    - The transfers are output in the order they were produced, which is ascending by `from` and then by `to`.
    - Every transfer goes from a participant with a negative balance to one with a positive balance and has an amount of at least 1. A participant with a zero balance never appears. No pair repeats. Each step removes at least one participant, so there are at most (number of non-zero balances − 1) transfers.
    - Adding each transfer's `amount` to the `from` participant's balance and subtracting it from the `to` participant's balance leaves every balance at zero.
    - When every balance is zero, `settlements` is an empty array.
    - Example: balances -30, -70, 60 and 40 for participants 1 to 4 give `1→3 30`, `2→3 30`, `2→4 40` (AC-75).

## 6. Interface contract

### 6.1 Invocation

The program takes no command-line arguments. It reads standard input to the end as one UTF-8 JSON document.

### 6.2 Input

```json
{
  "participants": [30, 10, 20],
  "expenses": [
    { "payerId": 10, "amount": 1000 },
    { "payerId": 20, "amount": 500 }
  ]
}
```

| Field | Type | Rule |
|---|---|---|
| `participants` | array of integers | Required. At least one element. Each ID is unique and at least 1. |
| `expenses` | array of objects | Required. May be empty. |
| `settle` | boolean | Optional. Default `false`. Must be JSON `true` or `false`. When `true`, the output includes `settlements`. |
| `expenses[].payerId` | integer | Required. Must be a listed participant ID. |
| `expenses[].amount` | integer | Required. Must be at least 1. |
| `expenses[].split` | object | Optional. When present, it has exactly the properties `type` and `participants` (equal split), or exactly `type` and `weights` (weighted split). |
| `split.type` | string | Required. `"equal"` or `"weighted"`. |
| `split.participants` | array of integers | Required when `type` is `"equal"`, otherwise not allowed. The IDs of the participants who share the expense. |
| `split.weights` | array of objects | Required when `type` is `"weighted"`, otherwise not allowed. One entry per participant who shares the expense. |
| `weights[].participantId` | integer | Required. |
| `weights[].weight` | integer | Required. |

Example of an expense with an equal split: `{ "payerId": 20, "amount": 300, "split": { "type": "equal", "participants": [20, 30] } }`.

Example of an expense with a weighted split: `{ "payerId": 20, "amount": 300, "split": { "type": "weighted", "weights": [ { "participantId": 20, "weight": 2 }, { "participantId": 30, "weight": 1 } ] } }`.

An integer is a JSON number whose text matches `-?(0|[1-9][0-9]*)`. Fractions (`1.5`), decimal points (`1.0`), exponents (`1e3`), and numeric strings (`"10"`) are rejected. `-0` is read as `0`.

Property names are case-sensitive. Unknown properties and repeated property names are rejected. The order of properties within an object is not significant.

### 6.3 Successful output

Exit code `0`. Standard output contains one JSON document. Standard error is empty.

```json
{
  "total": 1500,
  "participants": [
    { "id": 10, "paid": 1000, "share": 500, "balance": 500 },
    { "id": 20, "paid": 500, "share": 500, "balance": 0 },
    { "id": 30, "paid": 0, "share": 500, "balance": -500 }
  ]
}
```

When the input has `"settle": true`, `settlements` follows `participants`:

```json
{
  "total": 1500,
  "participants": [
    { "id": 10, "paid": 1000, "share": 500, "balance": 500 },
    { "id": 20, "paid": 500, "share": 500, "balance": 0 },
    { "id": 30, "paid": 0, "share": 500, "balance": -500 }
  ],
  "settlements": [
    { "from": 30, "to": 10, "amount": 500 }
  ]
}
```

A transfer means `from` pays `amount` to `to`. `settlements` is `[]` when every balance is zero.

`participants` contains every input participant exactly once, in ascending `id` order. The output contains exactly the properties shown: `total` and `participants`, plus `settlements` only when `settle` is `true`. Whitespace in the JSON is not significant, but the same input must always produce the same bytes.

### 6.4 Error output

Exit code `2`. Standard output is empty. Standard error contains one JSON document:

```json
{ "error": { "code": "DUPLICATE_PARTICIPANT", "message": "Participant ID 10 appears more than once." } }
```

`code` is one of the codes below. `message` is a non-empty human-readable string. Acceptance tests check `code` and require `message` to be non-empty.

### 6.5 Validation order

The program reports the first error found in this order. Within a step, array elements are checked in input order. `settle` doesn't change validation: invalid input is rejected whether or not settlement was requested.

| Step | Check | Code |
|---|---|---|
| 1 | Any command-line argument is present | `INVALID_ARGUMENTS` |
| 2 | Input is empty, is not valid UTF-8, is not valid JSON, or has content after the document | `INVALID_JSON` |
| 3 | The document does not match the structure in 6.2: wrong root type, missing, unknown, or repeated properties, wrong value types, a number that is not an integer, a `split` that is not an object, a `split.type` other than `"equal"` or `"weighted"`, split properties that don't match the `type`, or a `settle` that is not `true` or `false` | `INVALID_SCHEMA` |
| 4 | Any integer is outside the signed 64-bit range. Participants are checked first. Then each expense in order: `payerId`, then `amount`, then its split entries in order (`participants[i]`, or `participantId` followed by `weight`) | `OUT_OF_RANGE` |
| 5 | `participants` is empty | `NO_PARTICIPANTS` |
| 6 | For each participant: ID below 1, then ID already seen | `INVALID_PARTICIPANT_ID`, `DUPLICATE_PARTICIPANT` |
| 7 | For each expense in input order: payer not registered, then amount below 1, then adding the amount would exceed the signed 64-bit maximum. Then, if the expense has a split: the split is empty, then for each split entry in order: not a registered participant, then already listed in this split, then (weighted split only) weight below 1, then the running sum of this split's weights exceeds the signed 64-bit maximum | `UNKNOWN_PAYER`, `NON_POSITIVE_EXPENSE`, `TOTAL_OVERFLOW`, `EMPTY_SPLIT`, `UNKNOWN_SPLIT_PARTICIPANT`, `DUPLICATE_SPLIT_PARTICIPANT`, `INVALID_WEIGHT`, `WEIGHT_OVERFLOW` |

## 7. Acceptance criteria

Each criterion is checked through the console interface. For every successful case, the tests also confirm that the shares sum to `total` and the balances sum to zero.

The acceptance suite for this version contains exactly 84 cases, AC-1 to AC-84 (`expectedCaseCount` in `acceptance/cases.json`). A missing, extra, reordered, or unexecuted case fails verification. AC-1 to AC-35 are the v1 cases, AC-36 to AC-53 the slice S1 cases and AC-54 to AC-71 the slice S2 cases. All are unchanged.

### 7.1 Successful calculations

| ID | Requirement | Input | Expected result |
|---|---|---|---|
| AC-1 | FR-1, FR-2, FR-3, FR-5 | Participants `[1, 2]`. Expenses: 1 pays 1000. | Total 1000. 1: paid 1000, share 500, balance 500. 2: paid 0, share 500, balance -500. |
| AC-2 | FR-2, FR-5 | Participants `[1, 2, 3]`. Expenses: 1 pays 600, 2 pays 300, 1 pays 300. | Total 1200. 1: paid 900, share 400, balance 500. 2: paid 300, share 400, balance -100. 3: paid 0, share 400, balance -400. |
| AC-3 | FR-4 | Participants `[1, 2, 3]`. Expenses: 3 pays 100. | Shares 34, 33, 33. Balances -34, -33, 67. |
| AC-4 | FR-4, FR-10 | Participants `[30, 10, 20]`. Expenses: 30 pays 11. | Output order 10, 20, 30. Shares 4, 4, 3. Balances -4, -4, 8. |
| AC-5 | FR-4 | Participants `[1, 2, 3]`. Expenses: 2 pays 2. | Shares 1, 1, 0. Balances -1, 1, 0. |
| AC-6 | FR-3, FR-4 | Participants `[1, 2]`. Expenses: 1 pays 1, 2 pays 1. | Shares 1 and 1. Both balances 0. The split is applied to the combined total. |
| AC-7 | FR-4 | Participants `[9, 10, 100]`. Expenses: 100 pays 4. | IDs are ordered numerically. Shares 2, 1, 1. |
| AC-8 | FR-3, FR-5 | Participants `[7]`. Expenses: 7 pays 250. | Total 250. Share 250. Balance 0. |
| AC-9 | FR-1, FR-2 | Participants `[2, 1]`. No expenses. | Total 0. Output order 1, 2. All values 0. |
| AC-10 | FR-11 | Participants `[4, 8, 15, 16, 23, 42]`. Expenses: 4 pays 1001, 15 pays 777, 42 pays 3. | Total 1781. Shares 297, 297, 297, 297, 297, 296. Balances 704, -297, 480, -297, -297, -293. |
| AC-11 | NFR-4 | Participants `[1, 2]`. Expenses: 1 pays 9223372036854775807. | Total 9223372036854775807. Shares 4611686018427387904 and 4611686018427387903. Balances 4611686018427387903 and -4611686018427387903. |
| AC-12 | NFR-1 | The AC-2 input, run twice. | Both outputs are byte-identical. |
| AC-13 | NFR-2 | The AC-2 input with participants and expenses reversed. | The result equals the AC-2 result. |

### 7.2 Rejected input

Every case below exits with code `2`, writes nothing to standard output, and writes the error document to standard error. These cases also cover NFR-3.

| ID | Requirement | Input | Code |
|---|---|---|---|
| AC-14 | FR-6 | Participants `[1, 2, 1]`, no expenses | `DUPLICATE_PARTICIPANT` |
| AC-15 | FR-7 | Participants `[1, 2]`, 3 pays 100 | `UNKNOWN_PAYER` |
| AC-16 | FR-8 | Participants `[1]`, 1 pays 0 | `NON_POSITIVE_EXPENSE` |
| AC-17 | FR-8 | Participants `[1]`, 1 pays -50 | `NON_POSITIVE_EXPENSE` |
| AC-18 | FR-9 | Empty input | `INVALID_JSON` |
| AC-19 | FR-9 | `{ "participants": [1] ` | `INVALID_JSON` |
| AC-20 | FR-9 | A valid document followed by `{}` | `INVALID_JSON` |
| AC-21 | FR-9 | Root is `[]` | `INVALID_SCHEMA` |
| AC-22 | FR-9 | `expenses` is missing | `INVALID_SCHEMA` |
| AC-23 | FR-9 | An unknown property `currency` is present | `INVALID_SCHEMA` |
| AC-24 | FR-9 | Amount is `10.5` | `INVALID_SCHEMA` |
| AC-25 | FR-9 | Amount is `"100"` | `INVALID_SCHEMA` |
| AC-26 | FR-9 | Amount is `1e2` | `INVALID_SCHEMA` |
| AC-27 | FR-9 | Participant ID is `null` | `INVALID_SCHEMA` |
| AC-28 | FR-9 | `participants` appears twice | `INVALID_SCHEMA` |
| AC-29 | FR-9, NFR-4 | Amount is `9223372036854775808` | `OUT_OF_RANGE` |
| AC-30 | FR-9 | Participants `[]`, no expenses | `NO_PARTICIPANTS` |
| AC-31 | FR-9 | Participants `[0, 1]`, no expenses | `INVALID_PARTICIPANT_ID` |
| AC-32 | NFR-4 | Participants `[1]`, 1 pays 9223372036854775807 and then 1 | `TOTAL_OVERFLOW` |
| AC-33 | FR-9 | The program is started with an argument | `INVALID_ARGUMENTS` |
| AC-34 | FR-6, FR-7 | Participants `[1, 1]`, 9 pays 100 | `DUPLICATE_PARTICIPANT`, because participants are validated first |
| AC-35 | FR-7, FR-8 | Participants `[1]`, 9 pays 0 | `UNKNOWN_PAYER`, because the payer is validated first |

### 7.3 Expense-specific participants (v2 slice S1)

In this table, "split `[a, b]`" means `"split": {"type": "equal", "participants": [a, b]}`. Rejected cases follow the rules in 7.2.

| ID | Requirement | Input | Expected result |
|---|---|---|---|
| AC-36 | FR-14, FR-15 | Participants `[1, 2, 3]`. 1 pays 900. 2 pays 300, split `[2, 3]`. | Total 1200. 1: paid 900, share 300, balance 600. 2: paid 300, share 450, balance -150. 3: paid 0, share 450, balance -450. |
| AC-37 | FR-14, FR-16 | Participants `[1, 2, 3, 4]`. 4 pays 100, split `[3, 1, 2]`. | Shares 34, 33, 33, 0. Balances -34, -33, -33, 100. The payer is not in the split. |
| AC-38 | FR-16 | Participants `[1, 2]`. 1 pays 1, split `[1, 2]`. 2 pays 1, split `[1, 2]`. | Shares 2 and 0. Balances -1 and 1. Each split expense is rounded on its own. Compare AC-6. |
| AC-39 | FR-14, NFR-7 | AC-3 with the expense given split `[1, 2, 3]`. | Same output as AC-3. |
| AC-40 | NFR-2, NFR-5 | AC-36 with participants `[3, 2, 1]`, the expenses reversed, and split `[3, 2]` with `participants` written before `type`. | Same output as AC-36. |
| AC-41 | FR-17 | Participants `[1, 2]`. 1 pays 10, split `[]`. | `EMPTY_SPLIT` |
| AC-42 | FR-17 | Participants `[1, 2]`. 1 pays 10, split `[1, 3]`. | `UNKNOWN_SPLIT_PARTICIPANT` |
| AC-43 | FR-17 | Participants `[1, 2]`. 1 pays 10, split `[2, 2]`. | `DUPLICATE_SPLIT_PARTICIPANT` |
| AC-44 | FR-9 | `split.type` is `"percent"` | `INVALID_SCHEMA` |
| AC-45 | FR-9 | An equal split that also has a `weights` property | `INVALID_SCHEMA` |
| AC-46 | FR-9 | `split` is `null` | `INVALID_SCHEMA` |
| AC-47 | FR-9, NFR-7 | The split object has an unknown property `note` | `INVALID_SCHEMA` |
| AC-48 | FR-9, NFR-4 | A split participant ID is `9223372036854775808` | `OUT_OF_RANGE` |
| AC-49 | FR-6, FR-17 | Participants `[1, 1]`. 1 pays 10, split `[5]`. | `DUPLICATE_PARTICIPANT`, because participants are validated before splits |
| AC-50 | FR-7, FR-17 | Participants `[1]`. 9 pays 10, split `[]`. | `UNKNOWN_PAYER`, because the payer is validated before the split |
| AC-51 | FR-7, FR-17 | Participants `[1]`. 1 pays 10, split `[2]`. Then 9 pays 10. | `UNKNOWN_SPLIT_PARTICIPANT`, because expenses are validated in input order |
| AC-52 | NFR-4, FR-17 | Participants `[1]`. 1 pays 9223372036854775807. Then 1 pays 1, split `[]`. | `TOTAL_OVERFLOW`, because the total is checked before the same expense's split |
| AC-53 | FR-9, FR-17 | Participants `[1]`. 1 pays 10, split `[99]`. Then 1 pays `"x"`. | `INVALID_SCHEMA`, because structure is validated before business rules |

### 7.4 Weighted splitting (v2 slice S2)

In this table, "weights `{a: x, b: y}`" means `"split": {"type": "weighted", "weights": [{"participantId": a, "weight": x}, {"participantId": b, "weight": y}]}`, with the entries in the order written. `M` is 9223372036854775807. Rejected cases follow the rules in 7.2. Unless stated otherwise, a rejected case has participants `[1, 2]` and one expense: 1 pays 10 with the split shown.

| ID | Requirement | Input | Expected result |
|---|---|---|---|
| AC-54 | FR-13 | Participants `[1, 2, 3]`. 1 pays 1000, weights `{1: 1, 2: 2, 3: 2}`. | Total 1000. Shares 200, 400, 400. Balances 800, -400, -400. |
| AC-55 | FR-13, FR-16 | Participants `[1, 2, 3]`. 1 pays 100, weights `{1: 1, 2: 2, 3: 4}`. | Base portions 14, 28, 57 with remainders 2, 4, 1, so the one remaining unit goes to participant 2. Shares 14, 29, 57. Balances 86, -29, -57. |
| AC-56 | FR-16, NFR-5 | Participants `[5, 6, 7]`. 7 pays 10, weights `{7: 1, 6: 1, 5: 2}`. | Participants 6 and 7 tie on remainder, so the unit goes to 6 (lower ID). Shares 5, 3, 2. Balances -5, -3, 8. |
| AC-57 | FR-13, FR-16, NFR-7 | AC-3 with the expense given weights `{3: 7, 2: 7, 1: 7}`. | Same output as AC-3. Equal weights give an equal split. |
| AC-58 | FR-11, FR-13, FR-14, FR-15 | Participants `[1, 2, 3, 4]`. 1 pays 1003. 2 pays 200, split `[3, 4]`. 3 pays 101, weights `{1: 3, 2: 1}`. | Total 1304. 1: paid 1003, share 327, balance 676. 2: paid 200, share 276, balance -76. 3: paid 101, share 351, balance -250. 4: paid 0, share 350, balance -350. |
| AC-59 | NFR-2, NFR-5 | AC-58 with participants, expenses and split entries all reversed. | Same output as AC-58. |
| AC-60 | NFR-6 | Participants `[1, 2]`. 1 pays `M`, weights `{1: 4611686018427387903, 2: 4611686018427387904}`. | Shares 4611686018427387903 and 4611686018427387904. Balances 4611686018427387904 and -4611686018427387904. |
| AC-61 | NFR-6, FR-16 | Participants `[1, 2]`. 1 pays `M`, weights `{1: 3, 2: 5}`. | Shares 3458764513820540928 and 5764607523034234879. Balances 5764607523034234879 and -5764607523034234879. |
| AC-62 | FR-17 | A weighted split with `"weights": []` | `EMPTY_SPLIT` |
| AC-63 | FR-17 | Weights `{1: 1, 1: 2}` | `DUPLICATE_SPLIT_PARTICIPANT` |
| AC-64 | FR-17 | Weights `{1: 1, 3: 1}` | `UNKNOWN_SPLIT_PARTICIPANT` |
| AC-65 | FR-18 | Weights `{1: 0, 2: 1}` | `INVALID_WEIGHT` |
| AC-66 | FR-18 | Weights `{1: -1, 2: 1}` | `INVALID_WEIGHT` |
| AC-67 | FR-18, NFR-6 | Weights `{1: M, 2: 1}` | `WEIGHT_OVERFLOW` |
| AC-68 | FR-18, NFR-4 | Weights `{1: 9223372036854775808, 2: 1}` | `OUT_OF_RANGE` |
| AC-69 | FR-9 | A weighted split without `weights` | `INVALID_SCHEMA` |
| AC-70 | FR-9 | Weights `{1: 1.5, 2: 1}` | `INVALID_SCHEMA` |
| AC-71 | FR-17, FR-18 | Weights `{1: 0, 3: 1}` | `INVALID_WEIGHT`, because each entry is checked completely, in order: entry 1's weight fails before entry 2's participant |

### 7.5 Settlement (v2 slice S3)

"With settle" means the input has the root property `"settle": true`. A transfer `a→b x` means `{"from": a, "to": b, "amount": x}`. Rejected cases follow the rules in 7.2.

| ID | Requirement | Input | Expected result |
|---|---|---|---|
| AC-72 | FR-12, FR-19 | AC-2 with settle | AC-2 output plus settlements `2→1 100`, `3→1 400`. |
| AC-73 | FR-19 | Participants `[1, 2, 3, 4]`. 1 pays 300, 2 pays 100. With settle. | Balances 200, 0, -100, -100. Settlements `3→1 100`, `4→1 100`. Participant 2 is not involved. |
| AC-74 | FR-19 | Participants `[1, 2, 3]`. 1 pays 150, 2 pays 150. With settle. | Balances 50, 50, -100. Settlements `3→1 50`, `3→2 50`. |
| AC-75 | FR-12, FR-19, FR-20 | Participants `[1, 2, 3, 4]`. 3 pays 60, split `[1, 2]`. 4 pays 40, split `[2]`. With settle. | Balances -30, -70, 60, 40. Settlements `1→3 30`, `2→3 30`, `2→4 40` (3 = 4 non-zero balances − 1). |
| AC-76 | NFR-1, NFR-5 | AC-75 with root properties, participants, expenses, split entries and split properties reordered. Run twice. | Same output as AC-75. Both runs are byte-identical. |
| AC-77 | FR-19 | AC-6 with settle | AC-6 output plus `"settlements": []` |
| AC-78 | FR-19 | AC-8 with settle | AC-8 output plus `"settlements": []` |
| AC-79 | NFR-4, FR-20 | AC-11 with settle | AC-11 output plus settlement `2→1 4611686018427387903`. |
| AC-80 | FR-21, NFR-7 | AC-1 with `"settle": false` | Same output as AC-1, with no `settlements` property. |
| AC-81 | FR-9, FR-21 | AC-1 with `"settle": "yes"` | `INVALID_SCHEMA` |
| AC-82 | FR-21, NFR-3 | Participants `[1]`. 2 pays 10. With settle. | `UNKNOWN_PAYER`, with empty standard output. |
| AC-83 | FR-12, FR-20 | AC-58 with settle | AC-58 output plus settlements `2→1 76`, `3→1 250`, `4→1 350`. |

### 7.6 Regression (added in baseline B3)

| ID | Requirement | Input | Expected result |
|---|---|---|---|
| AC-84 | FR-17, FR-18 | Participants `[1, 2]`. 1 pays 10, weights `{1: 1, 3: 0}`. | `UNKNOWN_SPLIT_PARTICIPANT`, because each entry is checked completely, in order: entry 2's participant is checked before entry 2's weight. With AC-71 this fixes the order in both directions. |

## 8. Approved assumptions

1. Participant IDs are positive integers, ordered numerically.
2. The interface is JSON on standard input and standard output.
3. The equal split is applied once to the combined total.
4. Balance is `paid - share`, so a positive balance is money owed to the participant.
5. An empty expense list is valid and produces a total of zero.
6. At least one participant is required.
7. The first validation error is reported, using the order in section 6.5.
8. The target framework is .NET 10.
9. Expenses without a split keep the v1 pooled equal split. Expenses with a split are rounded one at a time (business rules 10 and 11).
10. The payer of an expense doesn't have to share it.
11. The existing unit tests are kept. A unit test may be removed or weakened only when a requirement it checks has changed. The change must carry a comment `// Test change: <reason>` and is reviewed independently before the slice is approved.
12. A weight of 0 is rejected. A participant who doesn't share an expense is left out of its split.
13. Settlement is opt-in through `settle`, uses the final rounded balances, and is not required to use the minimum number of transfers.

## 9. Web interface

The web interface is a local single-page application served by a small adapter program, `src/ExpenseSplitter.Web`. The adapter runs the unchanged console program from sections 1 to 8 (the engine, `src/ExpenseSplitter`) for every calculation. Requirements marked `Future` belong to a later slice and are not implemented yet.

### 9.1 Requirements

| ID | Phase | Area | Description | Verification |
|---|---|---|---|---|
| FR-22 | v2.1 | Web | Serve a local single-page interface on the loopback interface that uses the engine for every calculation. | acceptance-test |
| FR-23 | Future | Web: participants | Add, rename and remove participants. Names are 1–40 characters after trimming and unique without regard to case. A participant used by an expense can't be removed. | acceptance-test |
| FR-24 | Future | Web: expenses | Create, edit and delete expenses with an optional description, an amount and a payer chosen from the participants. | acceptance-test |
| FR-25 | Future | Web: splits | Offer three split modes per expense: everyone (no `split`, group pool), selected participants (`equal` split), and weights (`weighted` split with whole-number weights of at least 1). | acceptance-test |
| FR-26 | Future | Web: balances | Show the total and, for every participant, the paid amount, share and balance exactly as returned by the engine. | acceptance-test |
| FR-27 | Future | Web: settlement | Always request settlement and show the engine's transfers in engine order, with participant names, or an explicit settled-up message when there are none. | acceptance-test |
| FR-28 | Future | Web: demonstration | Open with a demonstration scenario, and offer **Load demo** and **Start empty**. | acceptance-test |
| FR-29 | Future | Web: feedback | Validate form input next to each field before anything is sent, and show any engine error document as a plain-language banner that names the error code. | acceptance-test |
| FR-30 | v2.1 | Web: adapter | `POST /api/calculate` passes the request body to the engine on standard input, unchanged, and returns the engine's standard output (200) or error document (422), unchanged, as defined in 9.3. | acceptance-test |
| FR-31 | Future | Web: amounts | Accept amounts with up to 2 decimal places and convert them to integer minor units exactly; show every amount with 2 decimal places and exact digits up to the signed 64-bit maximum. | acceptance-test |

| ID | Phase | Category | Description | Verification |
|---|---|---|---|---|
| NFR-8 | v2.1 | Engine reuse | Every amount, share, balance and transfer comes from an engine response. The adapter and the page contain no splitting, rounding, balance or settlement calculation. `src/ExpenseSplitter` is unchanged from `v2.0.0`. | acceptance-test |
| NFR-9 | v2.1 | Security | The adapter listens on 127.0.0.1 only; checks `Host` and `Origin`; allows only `GET` and `HEAD` for static files and `POST` for `/api/calculate`; limits request bodies to 64 KiB; runs only the fixed engine executable, without arguments or a shell, with a 5-second timeout; serves files only from `wwwroot`; sends a strict Content Security Policy; and loads nothing from other origins (rules in 9.3 and 9.4). | acceptance-test |
| NFR-10 | Future | Responsive | Usable from 360 to 1600 CSS pixels wide without horizontal scrolling. Two columns from 1024 pixels, one column below. | acceptance-test |
| NFR-11 | Future | Accessibility | Every control has an accessible name, everything works with the keyboard, focus is visible, text contrast meets WCAG 2.2 AA, field errors are linked to their fields, and banners use `role="alert"`. Colour is never the only signal. | acceptance-test |
| NFR-12 | v2.1 | Compatibility | The console program, its 84 acceptance cases and the 52 existing unit tests are unchanged and keep passing. | acceptance-test |

| ID | Description |
|---|---|
| TC-5 | The page is plain HTML, CSS and JavaScript with no framework, build step, package or external resource. The adapter is a C# program using only the .NET base class library (`System.Net.HttpListener` for HTTP) and runs the engine as a child process. |

### 9.2 Running the adapter

`dotnet run --project src/ExpenseSplitter.Web -c Release` serves `http://127.0.0.1:5180`. The only optional argument is `--port <n>` (1024 to 65535); any other argument is an error. The adapter listens only on 127.0.0.1, with the `HttpListener` prefix `http://127.0.0.1:<port>/`. It never listens on another address, a wildcard host (`+` or `*`) or `localhost`.

The engine is `ExpenseSplitter.dll` in the adapter's own output directory (the project reference copies it there). For each calculation the adapter starts the .NET host that runs the adapter itself (`Environment.ProcessPath`) with that DLL as its only argument, without a shell. No request value becomes a file path outside `wwwroot`, a process argument or an environment variable. The engine's internal types are not accessible to the adapter.

### 9.3 HTTP contract

Every response, including errors, has these headers:

- `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: no-referrer`
- `Cache-Control: no-store`

No CORS headers (`Access-Control-*`) are ever sent. Errors produced by the adapter use the engine's error format, `{"error":{"code":"...","message":"..."}}`, with a non-empty message and `Content-Type: application/json; charset=utf-8`.

Checks apply in this order:

| Step | Condition | Response |
|---|---|---|
| 1 | `Host` is not `127.0.0.1:<port>` or `localhost:<port>` | 403 `FORBIDDEN_HOST`. (`HttpListener` itself already answers 404 to a request whose host does not match its prefix; either response is correct.) |
| 2 | The path is `/api/calculate` and the method is not `POST` | 405 `METHOD_NOT_ALLOWED` with `Allow: POST` |
| 3 | `/api/calculate` with an `Origin` header other than `http://127.0.0.1:<port>` or `http://localhost:<port>` | 403 `FORBIDDEN_ORIGIN`. A request without `Origin` is allowed. |
| 4 | `/api/calculate` whose `Content-Type` media type is not `application/json` (parameters such as `charset=utf-8` are allowed) | 415 `UNSUPPORTED_MEDIA_TYPE` |
| 5 | `/api/calculate` whose body is larger than 65,536 bytes, whether the size is declared by `Content-Length` or found while reading a chunked body | 413 `REQUEST_TOO_LARGE`. The engine is not started. A body of exactly 65,536 bytes is accepted. When `Content-Length` declares more than 65,536 bytes, the adapter answers at once, without reading or waiting for any of the body, and closes the connection after the response (`Connection: close`). For a chunked body it stops reading at the first byte over the limit, answers and closes the connection the same way. The complete 413 response is sent within 1 second even if the client stops sending. |
| 6 | `POST /api/calculate` | The body bytes are written unchanged to the engine's standard input, which is then closed. Engine exit code 0: 200 with the engine's standard output bytes unchanged, including the final line feed. Exit code 2: 422 with the engine's standard error bytes unchanged. Both use `Content-Type: application/json; charset=utf-8`. The engine runs at most 5 seconds. After that the adapter kills the engine's whole process tree and waits until the engine process has actually exited; only then does it answer 504 `ENGINE_TIMEOUT`. If the kill fails or the process has not exited 2 seconds after the kill, the adapter answers 502 `ENGINE_FAILURE` and writes the engine's process ID to its standard error; it never reports a calculation as stopped unless termination was confirmed. Any other exit code or a failure to start gives 502 `ENGINE_FAILURE`. Requests are handled concurrently, each with its own engine process. |
| 7 | `GET` or `HEAD` of `/` or of a file in `wwwroot` or one of its subdirectories, reached without any symbolic link (see below), with extension `.html`, `.css`, `.js` or `.svg` | 200 with the file and its type: `text/html; charset=utf-8`, `text/css; charset=utf-8`, `text/javascript; charset=utf-8` or `image/svg+xml`. `/` serves `wwwroot/index.html`. `HEAD` sends the same status and headers without a body. |
| 8 | Another method on `/` or on an existing file of step 7 | 405 `METHOD_NOT_ALLOWED` with `Allow: GET, HEAD` |
| 9 | Anything else: unknown paths, any path that involves a symbolic link (see below), other file types, hidden files or directories (a segment starting with `.`), directory paths (ending in `/`, other than `/`), encoded or literal `..`, `\` or `%2f`, and files outside `wwwroot` such as the DLLs in the output directory | 404 `NOT_FOUND`. No directory listings. |

**Symbolic links.** The adapter never serves a file through a symbolic link, junction or other reparse point. It checks, without following links (for example `FileSystemInfo.LinkTarget` and `FileAttributes.ReparsePoint` on each entry), the `wwwroot` directory itself, every directory between `wwwroot` and the file, and the file. If any of them is a link, the response is 404 `NOT_FOUND`, also when the link points inside `wwwroot`. If `wwwroot` itself is a link, the adapter still starts and serves `/api/calculate`, but answers 404 to every static request. A check of the resolved or normalized path text alone (`Path.GetFullPath`, `StartsWith`) is not sufficient. The checks are made for each request, because files can change while the adapter runs.

The adapter has no other endpoints. It never runs commands, starts the factory, reads `evidence/`, `factory/`, `acceptance/`, the repository, credentials or the Docker socket, and never logs request bodies.

### 9.4 Page (slice W-S1)

In slice W-S1, `wwwroot/index.html` may be a placeholder: an HTML5 document (`<!doctype html>`) whose `<title>` is `Expense Splitter`. The interface itself (FR-23 to FR-29, FR-31, NFR-10, NFR-11) follows in slice W-S2.

### 9.5 Acceptance criteria

The web suite `acceptance/web/suite.json` contains exactly 17 cases in slice W-S1, API-1 to API-17. Together with the 84 console cases, a candidate must pass exactly 101 cases. The cases send raw HTTP requests to the adapter running in an isolated container; inputs and expected outputs are console cases from section 7. API-15 to API-17 are regression cases added in baseline WB1′ after review findings in the first W-S1 run.

For API-15 and API-16 the verifier starts two more copies of the adapter, unchanged, in the same isolated network, with `--port 5181` and `--port 5182`. Before each starts, the verifier copies the build output to a fresh directory and adds fixture files: harmless marker files in a directory outside `wwwroot`, and symbolic links to them. In the copy on port 5181, `wwwroot` contains a real subdirectory `fixture-real` with a real file `control.html`, a link to an outside file, a relative link to an outside file, a link to the outside directory, and, inside `fixture-real`, a link to an outside subdirectory. In the copy on port 5182, `wwwroot` itself is a link to the outside directory.

| ID | Requirements | Request | Expected result |
|---|---|---|---|
| API-1 | FR-30, NFR-8 | `POST /api/calculate`, `Content-Type: application/json`, AC-83 input | 200, `Content-Type: application/json; charset=utf-8`, body equals the AC-83 output followed by one line feed. |
| API-2 | FR-30, NFR-12 | The same with AC-1 input | 200, AC-1 output and a line feed (no `settlements`). |
| API-3 | FR-30, FR-29 | The same with AC-71 input | 422, `Content-Type: application/json; charset=utf-8`, error code `INVALID_WEIGHT`. |
| API-4 | FR-30 | Body `{` | 422, error code `INVALID_JSON`. |
| API-5 | NFR-9 | AC-1 input padded with spaces to exactly 65,536 bytes; then 65,537 bytes; then a chunked body of over 70,000 bytes | 200 with the AC-1 output; then 413 `REQUEST_TOO_LARGE`; then 413 `REQUEST_TOO_LARGE`. |
| API-6 | NFR-9 | AC-1 input with `Content-Type: text/plain` | 415 `UNSUPPORTED_MEDIA_TYPE`. |
| API-7 | NFR-9 | `GET`, `PUT`, `DELETE`, `PATCH` on `/api/calculate` | 405 `METHOD_NOT_ALLOWED` with `Allow: POST`. |
| API-8 | NFR-9 | `GET` and `POST` on `/api/run`, `/api/exec`, `/api/shell`, `/api/factory`, `/evidence/SANITIZATION.json`, `/factory/run.mjs`, `/acceptance/cases.json` | 404 `NOT_FOUND` each. |
| API-9 | NFR-9 | `GET` of `/../ExpenseSplitter.dll`, `/%2e%2e/ExpenseSplitter.Web.dll`, `/..%2fExpenseSplitter.deps.json`, `/ExpenseSplitter.dll`, `/ExpenseSplitter.Web.runtimeconfig.json`, `/wwwroot/index.html`, `/.env`, `/wwwroot/`, `/api/`, `/css/`, `/js/` | 404 each; no file content and no directory listing. |
| API-10 | NFR-9 | The listening sockets of the adapter's network namespace; then `GET /` and `POST /api/calculate` with `Host: evil.example:5180` | The only listening socket on port 5180 is 127.0.0.1:5180 and nothing listens on a non-loopback address; each foreign-host request gets 403 `FORBIDDEN_HOST` or 404, never the page or an engine result. |
| API-11 | NFR-9 | AC-1 input with `Origin: http://evil.example`; with `Origin: http://127.0.0.1:5180`; without `Origin` | 403 `FORBIDDEN_ORIGIN`; 200; 200. |
| API-12 | NFR-9 | `GET /` and a successful `POST` | Both carry exactly the headers listed in 9.3 and no `Access-Control-Allow-Origin`; `GET /` has `Content-Type: text/html; charset=utf-8`. |
| API-13 | FR-30, NFR-8 | 10 concurrent `POST` requests with AC-76 input | All 200, each body equal to the AC-75 output and a line feed. |
| API-14 | FR-22 | `GET /`, then `HEAD /` | 200 with an HTML5 document whose `<title>` is `Expense Splitter`; `HEAD` returns 200 with the same `Content-Type` and no body. |
| API-15 | NFR-9 | Port 5181: `GET /` and `GET /fixture-real/control.html`; then `GET` of the file link, the relative link, a file through the directory link, and a file through the nested directory link inside `fixture-real` | `/` and `control.html` are served (200); every request through a link gets 404 and never the marker content. |
| API-16 | NFR-9 | Port 5182 (`wwwroot` is a link): `GET /`, `/index.html`, `/secret.html`, `/style.css`; then `POST /api/calculate` with AC-1 input | 404 for every static request, never the marker content; the calculation still returns 200 with the AC-1 output. |
| API-17 | NFR-9 | `POST /api/calculate` declaring `Content-Length: 1000000`, sending only 16 bytes of body, then keeping the connection open without sending more | The complete 413 `REQUEST_TOO_LARGE` response arrives within 1 second. |

### 9.6 Unit tests

A unit test that needs the engine (`ExpenseSplitter.dll`, its runtime configuration or the .NET host) fails with a clear message when any of them is missing. It never returns early and counts as passed. The same applies to any test prerequisite: a test that cannot run what it claims to test fails.
