# Expense Splitter MVP — Product Specification and Acceptance Criteria

Status: Approved
Date: 2026-12-28

## 1. Overview

Expense Splitter is a .NET console application. It reads one JSON document that lists participants and the expenses they paid, splits the total equally, and writes each participant's balance as JSON.

The MVP is a single stateless calculation. It has no storage, network access, user accounts, or currency conversion.

## 2. Functional requirements

The verification method `acceptance-test` is the black-box acceptance suite in `acceptance/`, run by `npm run acceptance-test`.

| ID | Phase | Area | Description | Verification |
|---|---|---|---|---|
| FR-1 | MVP | Input | Accept a list of participant IDs and a list of expenses, each with a payer ID and an amount. | acceptance-test |
| FR-2 | MVP | Calculation | Calculate the total of all expenses. | acceptance-test |
| FR-3 | MVP | Calculation | Split the total equally across all participants using integer minor units. | acceptance-test |
| FR-4 | MVP | Calculation | Distribute remainder units one each in ascending participant ID order, so the shares add up to the exact total. | acceptance-test |
| FR-5 | MVP | Calculation | Calculate each participant's balance as the amount paid minus that participant's share. | acceptance-test |
| FR-6 | MVP | Validation | Reject duplicate participant IDs. | acceptance-test |
| FR-7 | MVP | Validation | Reject an expense whose payer is not a registered participant. | acceptance-test |
| FR-8 | MVP | Validation | Reject an expense whose amount is zero or negative. | acceptance-test |
| FR-9 | MVP | Validation | Reject malformed input and input that violates the input contract. | acceptance-test |
| FR-10 | MVP | Output | Write the result in the defined output contract, with participants in ascending ID order. | acceptance-test |
| FR-11 | MVP | Invariant | Ensure the sum of all participant balances equals zero. | acceptance-test |
| FR-12 | Future | Settlement | Suggest the payments that settle the balances. | |
| FR-13 | Future | Calculation | Support unequal or weighted splits. | |

## 3. Non-functional requirements

| ID | Phase | Category | Description | Verification |
|---|---|---|---|---|
| NFR-1 | MVP | Determinism | The same input always produces byte-identical output. | acceptance-test |
| NFR-2 | MVP | Determinism | Reordering participants or expenses does not change a successful result. | acceptance-test |
| NFR-3 | MVP | Robustness | Invalid input ends with the defined error response and never with an unhandled exception. | acceptance-test |
| NFR-4 | MVP | Numeric safety | Monetary arithmetic never silently overflows. | acceptance-test |

## 4. Constraints

| ID | Description |
|---|---|
| TC-1 | The application is a .NET console application written in C#, targeting .NET 10. |
| TC-2 | All monetary values are signed 64-bit integers in minor units. Floating-point and decimal types are not used for money. |
| TC-3 | Input is read from standard input. Results go to standard output and errors go to standard error. |
| TC-4 | The application has no runtime dependencies outside the .NET base class library. |
| BC-1 | The MVP covers one group, one currency, and one equal split of the combined total. |
| BC-2 | Persistence, multiple currencies, settlement transfers, and a graphical interface are out of scope. |

## 5. Business rules

1. **Money.** Every amount is an integer number of minor units, such as cents. The application does not interpret a currency.
2. **Participants.** Each participant is identified by a positive integer ID. IDs are unique.
3. **Payers.** Every expense's `payerId` must be one of the participant IDs.
4. **Expenses.** Every expense amount must be greater than zero. One participant may pay several expenses. A participant may pay none.
5. **Total.** `total` is the sum of all expense amounts.
6. **Equal split.** The split is applied once to `total`. With `n` participants:
   - `base = total / n` using integer division
   - `remainder = total % n`
   - Sort participants by ascending ID.
   - The first `remainder` participants receive `share = base + 1`.
   - Every other participant receives `share = base`.
7. **Balance.** `paid` is the sum of the expenses that participant paid. `balance = paid - share`.
   - A positive balance means the participant is owed that amount.
   - A negative balance means the participant owes that amount.
8. **Invariants.** The shares sum to `total`, the paid amounts sum to `total`, and the balances sum to zero.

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
| `expenses[].payerId` | integer | Required. Must be a listed participant ID. |
| `expenses[].amount` | integer | Required. Must be at least 1. |

An integer is a JSON number whose text matches `-?(0|[1-9][0-9]*)`. Fractions (`1.5`), decimal points (`1.0`), exponents (`1e3`), and numeric strings (`"10"`) are rejected. `-0` is read as `0`.

Property names are case-sensitive. Unknown properties and repeated property names are rejected.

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

`participants` contains every input participant exactly once, in ascending `id` order. The output contains exactly the properties shown. Whitespace in the JSON is not significant, but the same input must always produce the same bytes.

### 6.4 Error output

Exit code `2`. Standard output is empty. Standard error contains one JSON document:

```json
{ "error": { "code": "DUPLICATE_PARTICIPANT", "message": "Participant ID 10 appears more than once." } }
```

`code` is one of the codes below. `message` is a non-empty human-readable string. Acceptance tests check `code` and require `message` to be non-empty.

### 6.5 Validation order

The program reports the first error found in this order. Within a step, array elements are checked in input order.

| Step | Check | Code |
|---|---|---|
| 1 | Any command-line argument is present | `INVALID_ARGUMENTS` |
| 2 | Input is empty, is not valid UTF-8, is not valid JSON, or has content after the document | `INVALID_JSON` |
| 3 | The document does not match the structure in 6.2: wrong root type, missing, unknown, or repeated properties, wrong value types, or a number that is not an integer | `INVALID_SCHEMA` |
| 4 | Any integer is outside the signed 64-bit range. Participants are checked first, then each expense's `payerId` followed by `amount` | `OUT_OF_RANGE` |
| 5 | `participants` is empty | `NO_PARTICIPANTS` |
| 6 | For each participant: ID below 1, then ID already seen | `INVALID_PARTICIPANT_ID`, `DUPLICATE_PARTICIPANT` |
| 7 | For each expense: payer not registered, then amount below 1, then adding the amount would exceed the signed 64-bit maximum | `UNKNOWN_PAYER`, `NON_POSITIVE_EXPENSE`, `TOTAL_OVERFLOW` |

## 7. Acceptance criteria

Each criterion is checked through the console interface. For every successful case, the tests also confirm that the shares sum to `total` and the balances sum to zero.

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

## 8. Approved assumptions

1. Participant IDs are positive integers, ordered numerically.
2. The interface is JSON on standard input and standard output.
3. The equal split is applied once to the combined total.
4. Balance is `paid - share`, so a positive balance is money owed to the participant.
5. An empty expense list is valid and produces a total of zero.
6. At least one participant is required.
7. The first validation error is reported, using the order in section 6.5.
8. The target framework is .NET 10.
