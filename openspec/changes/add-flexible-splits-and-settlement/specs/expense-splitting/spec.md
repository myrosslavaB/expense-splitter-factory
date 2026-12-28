## MODIFIED Requirements

### Requirement: FR-1
The application SHALL satisfy FR-1: Accept a list of participant IDs, a list of expenses each with a payer ID, an amount and an optional split, and an optional settlement request. Verification: acceptance-test.

#### Scenario: FR-1 acceptance
- **WHEN** the acceptance cases for FR-1 are run against the application
- **THEN** every such case passes

#### Scenario: Optional properties accepted
- **WHEN** an input contains an expense with a valid `split` object and a root `settle` boolean
- **THEN** the application accepts the input and produces a successful result

### Requirement: FR-3
The application SHALL satisfy FR-3: Split the combined total of the expenses that have no split equally across all participants using integer minor units. Verification: acceptance-test.

#### Scenario: FR-3 acceptance
- **WHEN** the acceptance cases for FR-3 are run against the application
- **THEN** every such case passes

#### Scenario: Pool excludes split expenses
- **WHEN** participants [1,2,3] have an expense of 900 without a split and an expense of 300 split equally between 2 and 3 (AC-36)
- **THEN** only the 900 is split equally, giving each participant 300 from the pool

### Requirement: FR-10
The application SHALL satisfy FR-10: Write the result in the defined output contract, with participants in ascending ID order, and with settlements only when requested. Verification: acceptance-test.

#### Scenario: FR-10 acceptance
- **WHEN** the acceptance cases for FR-10 are run against the application
- **THEN** every such case passes

#### Scenario: Settlements follow participants
- **WHEN** the input sets `settle` to true
- **THEN** the output contains `total`, `participants` and `settlements` in that order and no other properties

## ADDED Requirements

### Requirement: NFR-5
The application SHALL satisfy NFR-5: Reordering participants, expenses or the entries of a split does not change a successful result, including settlements. Verification: acceptance-test.

#### Scenario: Reordered split entries
- **WHEN** the AC-58 input is run with participants, expenses and split entries reversed (AC-59)
- **THEN** the output is identical to the AC-58 output

### Requirement: NFR-7
The application SHALL satisfy NFR-7: Every input valid in v1 produces byte-identical output, and every input rejected in v1 that does not use `split` or `settle` is rejected with the same error code. Verification: acceptance-test.

#### Scenario: v1 suite unchanged
- **WHEN** acceptance cases AC-1 to AC-35 are run unchanged against a v2 candidate
- **THEN** every such case passes

#### Scenario: Settlement not requested
- **WHEN** the AC-1 input is run with `settle` set to false (AC-80)
- **THEN** the output is identical to the AC-1 output
