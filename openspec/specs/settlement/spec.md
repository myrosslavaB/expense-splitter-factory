# settlement Specification

## Purpose

On request, calculate a deterministic list of transfers between participants that settles every balance without unnecessary transfers.

## Requirements

### Requirement: FR-12
The application SHALL satisfy FR-12: When the input requests settlement, output the transfers that settle all balances. Verification: acceptance-test.

#### Scenario: Settlement requested
- **WHEN** the AC-2 input is run with `settle` set to true (AC-72)
- **THEN** the output adds the transfers 2 to 1 of 100 and 3 to 1 of 400

### Requirement: FR-19
The application SHALL satisfy FR-19: Match debtors and creditors in ascending ID order, transferring the smaller outstanding amount each step. Transfers have amount at least 1, involve no zero-balance participant, repeat no pair, number at most the non-zero balances minus one, and are ordered by payer ID then recipient ID. Verification: acceptance-test.

#### Scenario: Zero balance not involved
- **WHEN** a participant's balance is zero (AC-73)
- **THEN** no transfer names that participant

#### Scenario: Debtor pays several creditors
- **WHEN** balances are -30, -70, 60 and 40 for participants 1 to 4 (AC-75)
- **THEN** the transfers are 1 to 3 of 30, 2 to 3 of 30 and 2 to 4 of 40

#### Scenario: Nothing to settle
- **WHEN** every balance is zero (AC-77)
- **THEN** `settlements` is an empty array

### Requirement: FR-20
The application SHALL satisfy FR-20: Applying all transfers brings every participant's balance to zero. Verification: acceptance-test.

#### Scenario: Settlement invariant
- **WHEN** settlement is requested for any valid input (AC-75, AC-79, AC-83)
- **THEN** adding each transfer amount to the payer's balance and subtracting it from the recipient's balance leaves every balance at zero

### Requirement: FR-21
The application SHALL satisfy FR-21: Include `settlements` only when `settle` is true; otherwise the output has exactly the v1 properties. Verification: acceptance-test.

#### Scenario: Settlement not requested
- **WHEN** `settle` is false or absent (AC-80)
- **THEN** the output has no `settlements` property

#### Scenario: Invalid settlement flag
- **WHEN** `settle` is not a boolean (AC-81)
- **THEN** the application exits with code 2 and reports `INVALID_SCHEMA`
