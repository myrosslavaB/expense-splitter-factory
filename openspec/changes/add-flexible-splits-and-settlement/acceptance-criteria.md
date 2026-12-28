# Acceptance Criteria: AC-36 to AC-84

Status: approved. S1 (AC-36 to AC-53) is frozen in baseline B1 (`acceptance/cases.json`, `expectedCaseCount` 53) S2 (AC-54 to AC-71) in baseline B2 (`expectedCaseCount` 71), and S3 (AC-72 to AC-83) with regression case AC-84 in baseline B3 (`expectedCaseCount` 84).

These cases are written from the specification, before implementation, by the acceptance author. They don't depend on the maker or the checker. Each one runs through the console interface on the unchanged verifier.

- **Successful cases:** exit code 0, empty standard error, and the whole output compared exactly with integer precision. The verifier also checks that shares sum to `total`, paid amounts sum to `total` and balances sum to zero. With F2 it also checks that the settlements bring every balance to zero.
- **Rejected cases:** exit code 2, empty standard output, and the error document on standard error.

All expected values were worked out by hand and cross-checked against an independent reference model of `design.md` §5.

AC-1 to AC-35 stay unchanged and run on every v2 candidate.

Notation: `S=eq[3,4]` means `"split":{"type":"equal","participants":[3,4]}`. `S=w{1:3,2:1}` means `"split":{"type":"weighted","weights":[{"participantId":1,"weight":3},{"participantId":2,"weight":1}]}`, with entries in the order written. `M` = 9223372036854775807.

## Slice S1: expense scope (AC-36 to AC-53)

| ID | Requirements | Input | Expected result |
|---|---|---|---|
| AC-36 | FR-14, FR-15 | P `[1,2,3]`. 1 pays 900. 2 pays 300 `S=eq[2,3]`. | Total 1200. Shares 300, 450, 450. Balances 600, −150, −450. |
| AC-37 | FR-14, FR-16 | P `[1,2,3,4]`. 4 pays 100 `S=eq[3,1,2]`. | Shares 34, 33, 33, 0. Balances −34, −33, −33, 100. The payer is not in the split. |
| AC-38 | FR-16 | P `[1,2]`. 1 pays 1 `S=eq[1,2]`. 2 pays 1 `S=eq[1,2]`. | Shares 2, 0. Balances −1, 1. Each split expense is allocated on its own (compare AC-6). |
| AC-39 | FR-14, NFR-7 | AC-3 with the expense given `S=eq[1,2,3]`. | Output identical to AC-3. |
| AC-40 | NFR-2, NFR-5 | AC-36 with participants `[3,2,1]`, expenses reversed, and the split written `[3,2]`. | Output identical to AC-36. |
| AC-41 | FR-17 | P `[1,2]`. 1 pays 10 `S=eq[]`. | `EMPTY_SPLIT` |
| AC-42 | FR-17 | P `[1,2]`. 1 pays 10 `S=eq[1,3]`. | `UNKNOWN_SPLIT_PARTICIPANT` |
| AC-43 | FR-17 | P `[1,2]`. 1 pays 10 `S=eq[2,2]`. | `DUPLICATE_SPLIT_PARTICIPANT` |
| AC-44 | FR-9 | `split.type` is `"percent"` | `INVALID_SCHEMA` |
| AC-45 | FR-9 | An `equal` split that also has `weights` | `INVALID_SCHEMA` |
| AC-46 | FR-9 | `split` is `null` | `INVALID_SCHEMA` |
| AC-47 | FR-9, NFR-7 | The split object has an unknown property `note` | `INVALID_SCHEMA` |
| AC-48 | FR-9 | A split participant is `9223372036854775808` | `OUT_OF_RANGE` |
| AC-49 | FR-6, FR-17 | P `[1,1]`. 1 pays 10 `S=eq[5]`. | `DUPLICATE_PARTICIPANT`: participants are validated first. |
| AC-50 | FR-7, FR-17 | P `[1]`. 9 pays 10 `S=eq[]`. | `UNKNOWN_PAYER`: the payer is checked before the split. |
| AC-51 | FR-7, FR-17 | P `[1]`. 1 pays 10 `S=eq[2]`. Then 9 pays 10. | `UNKNOWN_SPLIT_PARTICIPANT`: expenses are checked in input order. |
| AC-52 | NFR-4, FR-17 | P `[1]`. 1 pays M. Then 1 pays 1 `S=eq[]`. | `TOTAL_OVERFLOW`: overflow is checked before the split of the same expense. |
| AC-53 | FR-9, FR-17 | P `[1]`. 1 pays 10 `S=eq[99]`. Then 1 pays `"x"`. | `INVALID_SCHEMA`: structure is checked before business rules. |

## Slice S2: weighted splitting (AC-54 to AC-71)

| ID | Requirements | Input | Expected result |
|---|---|---|---|
| AC-54 | FR-13 | P `[1,2,3]`. 1 pays 1000 `S=w{1:1,2:2,3:2}`. | Shares 200, 400, 400. Balances 800, −400, −400. |
| AC-55 | FR-13, FR-16 | P `[1,2,3]`. 1 pays 100 `S=w{1:1,2:2,3:4}`. | Base portions 14, 28, 57 with remainders 2, 4, 1, so the 1 leftover unit goes to participant 2. Shares 14, 29, 57. Balances 86, −29, −57. |
| AC-56 | FR-16, NFR-5 | P `[5,6,7]`. 7 pays 10 `S=w{7:1,6:1,5:2}`. | Participants 6 and 7 tie on remainder, so the unit goes to 6 (lower ID). Shares 5, 3, 2. Balances −5, −3, 8. |
| AC-57 | FR-13, FR-16 | AC-3 with the expense given `S=w{3:7,2:7,1:7}`. | Output identical to AC-3. Equal weights give an equal split. |
| AC-58 | FR-11, FR-13, FR-14, FR-15 | P `[1,2,3,4]`. 1 pays 1003. 2 pays 200 `S=eq[3,4]`. 3 pays 101 `S=w{1:3,2:1}`. | Total 1304. Shares 327, 276, 351, 350. Balances 676, −76, −250, −350. |
| AC-59 | NFR-2, NFR-5 | AC-58 with participants, expenses and split entries all reversed. | Output identical to AC-58. |
| AC-60 | NFR-6 | P `[1,2]`. 1 pays M `S=w{1:4611686018427387903,2:4611686018427387904}`. | Shares 4611686018427387903, 4611686018427387904. Balances 4611686018427387904, −4611686018427387904. |
| AC-61 | NFR-6, FR-16 | P `[1,2]`. 1 pays M `S=w{1:3,2:5}`. | Shares 3458764513820540928, 5764607523034234879. Balances 5764607523034234879, −5764607523034234879. |
| AC-62 | FR-17 | A `weighted` split with `weights: []` | `EMPTY_SPLIT` |
| AC-63 | FR-17 | P `[1,2]`. `S=w{1:1,1:2}` | `DUPLICATE_SPLIT_PARTICIPANT` |
| AC-64 | FR-17 | P `[1,2]`. `S=w{1:1,3:1}` | `UNKNOWN_SPLIT_PARTICIPANT` |
| AC-65 | FR-18 | P `[1,2]`. `S=w{1:0,2:1}` | `INVALID_WEIGHT` |
| AC-66 | FR-18 | P `[1,2]`. `S=w{1:-1,2:1}` | `INVALID_WEIGHT` |
| AC-67 | FR-18, NFR-6 | P `[1,2]`. `S=w{1:M,2:1}` | `WEIGHT_OVERFLOW` |
| AC-68 | FR-18 | A weight of `9223372036854775808` | `OUT_OF_RANGE` |
| AC-69 | FR-9 | A `weighted` split without `weights` | `INVALID_SCHEMA` |
| AC-70 | FR-9 | A weight of `1.5` | `INVALID_SCHEMA` |
| AC-71 | FR-17, FR-18 | P `[1,2]`. `S=w{1:0,3:1}` | `INVALID_WEIGHT`: entries are checked in order, so entry 1's weight fails before entry 2's membership. |

## Slice S3: settlement (AC-72 to AC-83)

| ID | Requirements | Input | Expected result |
|---|---|---|---|
| AC-72 | FR-12, FR-19 | AC-2 with `"settle": true` | AC-2 output plus settlements `2→1 100`, `3→1 400`. |
| AC-73 | FR-19 | P `[1,2,3,4]`. 1 pays 300, 2 pays 100, settle. | Balances 200, 0, −100, −100. Settlements `3→1 100`, `4→1 100`. Participant 2 is not involved. |
| AC-74 | FR-19 | P `[1,2,3]`. 1 pays 150, 2 pays 150, settle. | Balances 50, 50, −100. Settlements `3→1 50`, `3→2 50`. |
| AC-75 | FR-12, FR-19, FR-20 | P `[1,2,3,4]`. 3 pays 60 `S=eq[1,2]`. 4 pays 40 `S=eq[2]`. Settle. | Balances −30, −70, 60, 40. Settlements `1→3 30`, `2→3 30`, `2→4 40` (3 = 4 non-zero balances − 1). |
| AC-76 | NFR-1, NFR-5 | AC-75 with root properties, participants, expenses and split entries reordered. Run twice. | Output identical to AC-75. Both runs are byte-identical. |
| AC-77 | FR-19 | AC-6 with settle | AC-6 output plus `"settlements": []` |
| AC-78 | FR-19 | AC-8 with settle | AC-8 output plus `"settlements": []` |
| AC-79 | NFR-4, FR-20 | AC-11 with settle | AC-11 output plus settlement `2→1 4611686018427387903`. |
| AC-80 | FR-21, NFR-7 | AC-1 with `"settle": false` | Output identical to AC-1, with no `settlements` property. |
| AC-81 | FR-9, FR-21 | `"settle": "yes"` | `INVALID_SCHEMA` |
| AC-82 | FR-21, NFR-3 | P `[1]`. 2 pays 10, settle. | `UNKNOWN_PAYER`, empty standard output. |
| AC-83 | FR-12, FR-20 | AC-58 with settle | AC-58 output plus settlements `2→1 76`, `3→1 250`, `4→1 350`. |

## Regression added in baseline B3 (AC-84)

The B2 independent review found that no approved case detects an implementation that checks every weight before any split participant. AC-71 detects only the opposite order. AC-84 was added at B3 by human direction. Together the two cases fix the per-entry order of validation step 7 in both directions.

| ID | Requirements | Input | Expected result |
|---|---|---|---|
| AC-84 | FR-17, FR-18 | P `[1,2]`. 1 pays 10 `S=w{1:1,3:0}`. | `UNKNOWN_SPLIT_PARTICIPANT`: entry 2's participant is checked before entry 2's weight. |

## Coverage

| Requirement | Cases |
|---|---|
| FR-1, FR-10 (modified) | All successful v2 cases |
| FR-3 (modified) | AC-36, AC-58, plus AC-1–13 |
| FR-12 | AC-72, AC-75, AC-83 |
| FR-13 | AC-54, AC-55, AC-57, AC-58 |
| FR-14 | AC-36, AC-37, AC-39, AC-58 |
| FR-15 | AC-36, AC-58 |
| FR-16 | AC-37, AC-38, AC-55, AC-56, AC-57, AC-61 |
| FR-17 | AC-41–43, AC-49–53, AC-62–64, AC-71, AC-84 |
| FR-18 | AC-65–68, AC-71, AC-84 |
| FR-19 | AC-72–75, AC-77, AC-78 |
| FR-20 | AC-75, AC-79, AC-83 |
| FR-21 | AC-80–82 |
| NFR-5 | AC-40, AC-56, AC-59, AC-76 |
| NFR-6 | AC-60, AC-61, AC-67 |
| NFR-7 | AC-39, AC-47, AC-80, plus AC-1–35 unchanged |
