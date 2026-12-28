# expense-splitting Specification

## Purpose
Split a group's expenses equally in integer minor units and report each participant's balance. The full contract and acceptance criteria are in docs/requirements.md.

## Requirements

### Requirement: FR-1
The application SHALL satisfy FR-1: Accept a list of participant IDs, a list of expenses each with a payer ID, an amount and an optional split, and an optional settlement request. Verification: acceptance-test.

#### Scenario: FR-1 acceptance
- **WHEN** the acceptance cases for FR-1 are run against the application
- **THEN** every such case passes

#### Scenario: Optional properties accepted
- **WHEN** an input contains an expense with a valid `split` object and a root `settle` boolean
- **THEN** the application accepts the input and produces a successful result

### Requirement: FR-2
The application SHALL satisfy FR-2: Calculate the total of all expenses. Verification: acceptance-test.

#### Scenario: FR-2 acceptance
- **WHEN** the acceptance cases for FR-2 are run against the application
- **THEN** every such case passes

### Requirement: FR-3
The application SHALL satisfy FR-3: Split the combined total of the expenses that have no split equally across all participants using integer minor units. Verification: acceptance-test.

#### Scenario: FR-3 acceptance
- **WHEN** the acceptance cases for FR-3 are run against the application
- **THEN** every such case passes

#### Scenario: Pool excludes split expenses
- **WHEN** participants [1,2,3] have an expense of 900 without a split and an expense of 300 split equally between 2 and 3 (AC-36)
- **THEN** only the 900 is split equally, giving each participant 300 from the pool

### Requirement: FR-4
The application SHALL satisfy FR-4: Distribute remainder units one each in ascending participant ID order, so the shares add up to the exact total. Verification: acceptance-test.

#### Scenario: FR-4 acceptance
- **WHEN** the acceptance cases for FR-4 are run against the application
- **THEN** every such case passes

### Requirement: FR-5
The application SHALL satisfy FR-5: Calculate each participant's balance as the amount paid minus that participant's share. Verification: acceptance-test.

#### Scenario: FR-5 acceptance
- **WHEN** the acceptance cases for FR-5 are run against the application
- **THEN** every such case passes

### Requirement: FR-6
The application SHALL satisfy FR-6: Reject duplicate participant IDs. Verification: acceptance-test.

#### Scenario: FR-6 acceptance
- **WHEN** the acceptance cases for FR-6 are run against the application
- **THEN** every such case passes

### Requirement: FR-7
The application SHALL satisfy FR-7: Reject an expense whose payer is not a registered participant. Verification: acceptance-test.

#### Scenario: FR-7 acceptance
- **WHEN** the acceptance cases for FR-7 are run against the application
- **THEN** every such case passes

### Requirement: FR-8
The application SHALL satisfy FR-8: Reject an expense whose amount is zero or negative. Verification: acceptance-test.

#### Scenario: FR-8 acceptance
- **WHEN** the acceptance cases for FR-8 are run against the application
- **THEN** every such case passes

### Requirement: FR-9
The application SHALL satisfy FR-9: Reject malformed input and input that violates the input contract. Verification: acceptance-test.

#### Scenario: FR-9 acceptance
- **WHEN** the acceptance cases for FR-9 are run against the application
- **THEN** every such case passes

### Requirement: FR-10
The application SHALL satisfy FR-10: Write the result in the defined output contract, with participants in ascending ID order, and with settlements only when requested. Verification: acceptance-test.

#### Scenario: FR-10 acceptance
- **WHEN** the acceptance cases for FR-10 are run against the application
- **THEN** every such case passes

#### Scenario: Settlements follow participants
- **WHEN** the input sets `settle` to true
- **THEN** the output contains `total`, `participants` and `settlements` in that order and no other properties

### Requirement: FR-11
The application SHALL satisfy FR-11: Ensure the sum of all participant balances equals zero. Verification: acceptance-test.

#### Scenario: FR-11 acceptance
- **WHEN** the acceptance cases for FR-11 are run against the application
- **THEN** every such case passes

### Requirement: NFR-1
The application SHALL satisfy NFR-1: The same input always produces byte-identical output. Verification: acceptance-test.

#### Scenario: NFR-1 acceptance
- **WHEN** the acceptance cases for NFR-1 are run against the application
- **THEN** every such case passes

### Requirement: NFR-2
The application SHALL satisfy NFR-2: Reordering participants or expenses does not change a successful result. Verification: acceptance-test.

#### Scenario: NFR-2 acceptance
- **WHEN** the acceptance cases for NFR-2 are run against the application
- **THEN** every such case passes

### Requirement: NFR-3
The application SHALL satisfy NFR-3: Invalid input ends with the defined error response and never with an unhandled exception. Verification: acceptance-test.

#### Scenario: NFR-3 acceptance
- **WHEN** the acceptance cases for NFR-3 are run against the application
- **THEN** every such case passes

### Requirement: NFR-4
The application SHALL satisfy NFR-4: Monetary arithmetic never silently overflows. Verification: acceptance-test.

#### Scenario: NFR-4 acceptance
- **WHEN** the acceptance cases for NFR-4 are run against the application
- **THEN** every such case passes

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
