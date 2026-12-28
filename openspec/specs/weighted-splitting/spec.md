# weighted-splitting Specification

## Purpose

Split an expense among listed participants in proportion to positive integer weights, with exact integer arithmetic and validated weights.

## Requirements

### Requirement: FR-13
The application SHALL satisfy FR-13: Split an expense among listed participants in proportion to positive integer weights. Verification: acceptance-test.

#### Scenario: Exact weighted split
- **WHEN** participant 1 pays 1000 with weights 1, 2 and 2 for participants 1, 2 and 3 (AC-54)
- **THEN** the shares are 200, 400 and 400

#### Scenario: Largest remainder
- **WHEN** participant 1 pays 100 with weights 1, 2 and 4 for participants 1, 2 and 3 (AC-55)
- **THEN** the shares are 14, 29 and 57

### Requirement: FR-18
The application SHALL satisfy FR-18: Reject weights below 1 and a split whose weights sum to more than the signed 64-bit maximum. Verification: acceptance-test.

#### Scenario: Zero weight
- **WHEN** a weighted split contains a weight of 0 (AC-65)
- **THEN** the application exits with code 2 and reports `INVALID_WEIGHT`

#### Scenario: Weight sum overflow
- **WHEN** the weights of one split sum to more than 9223372036854775807 (AC-67)
- **THEN** the application exits with code 2 and reports `WEIGHT_OVERFLOW`

### Requirement: NFR-6
The application SHALL satisfy NFR-6: Weighted allocation uses exact integer arithmetic; intermediate products never overflow, and floating-point or decimal types are not used. Verification: acceptance-test.

#### Scenario: Maximum amount with large weights
- **WHEN** an amount of 9223372036854775807 is split with weights 4611686018427387903 and 4611686018427387904 (AC-60)
- **THEN** the shares equal the weights exactly and the balances sum to zero
