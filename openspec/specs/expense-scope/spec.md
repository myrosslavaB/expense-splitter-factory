# expense-scope Specification

## Purpose

Define which participants share each expense, how an expense with an explicit split is allocated exactly in integer minor units, and how split membership is validated.

## Requirements

### Requirement: FR-14
The application SHALL satisfy FR-14: Allow an expense to be shared equally by a listed subset of the group's participants. Verification: acceptance-test.

#### Scenario: Equal split among a subset
- **WHEN** participant 4 pays 100 split equally among participants 3, 1 and 2 of the group [1,2,3,4] (AC-37)
- **THEN** the shares are 34, 33, 33 and 0 and the balances are -34, -33, -33 and 100

### Requirement: FR-15
The application SHALL satisfy FR-15: Apply an expense without a split to the entire group, pooled with the other expenses without a split. Verification: acceptance-test.

#### Scenario: Default scope is the whole group
- **WHEN** an expense has no `split` property (AC-36)
- **THEN** its amount is added to the group pool, which is split equally across all participants

### Requirement: FR-16
The application SHALL satisfy FR-16: Allocate each split expense on its own. Each listed participant receives floor(amount x weight / total weight), an equal split using weight 1. The remaining units go one each by largest remainder, ties by ascending ID, so the portions sum exactly to the expense amount. Verification: acceptance-test.

#### Scenario: Split expenses are not pooled
- **WHEN** participants 1 and 2 each pay 1 with an equal split between 1 and 2 (AC-38)
- **THEN** each expense gives its remaining unit to participant 1, so the shares are 2 and 0

#### Scenario: Remainder to the lowest ID
- **WHEN** an amount of 100 is split equally among three participants (AC-37)
- **THEN** the participant with the lowest ID receives 34 and the others 33

### Requirement: FR-17
The application SHALL satisfy FR-17: Reject an empty split, a split participant who is not in the group, and a participant listed more than once in one split. Verification: acceptance-test.

#### Scenario: Empty split
- **WHEN** an expense has an equal split with an empty participant list (AC-41)
- **THEN** the application exits with code 2 and reports `EMPTY_SPLIT`

#### Scenario: Non-member in split
- **WHEN** a split lists a participant ID that is not in the group (AC-42)
- **THEN** the application exits with code 2 and reports `UNKNOWN_SPLIT_PARTICIPANT`

#### Scenario: Duplicate in split
- **WHEN** a split lists the same participant twice (AC-43)
- **THEN** the application exits with code 2 and reports `DUPLICATE_SPLIT_PARTICIPANT`
