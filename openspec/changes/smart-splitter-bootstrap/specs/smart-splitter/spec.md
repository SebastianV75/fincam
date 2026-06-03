# Smart Splitter Specification

## Purpose

Define deterministic split behavior for monetary transactions and the unit-testable contract that proves it.

## Requirements

### Requirement: Deterministic Cent Allocation

The system MUST calculate each split as `floor(totalCents * percentage / 100)`. Any remainder MUST be assigned to exactly one primary account. The sum of persisted split amounts SHALL equal the original transaction total.

#### Scenario: Exact split without remainder

- GIVEN `totalCents=1000` and percentages `30,30,40`
- WHEN the Smart Splitter runs
- THEN the result is `300,300,400`

#### Scenario: Remainder goes to the primary account

- GIVEN `totalCents=1000`, percentages `33,33,33`, and one primary target
- WHEN the Smart Splitter runs
- THEN the result is `340,330,330`

### Requirement: Invalid Split Inputs Are Rejected

The system MUST reject split requests whose percentages do not sum to 100. The system MUST reject a split when remainder exists and no single primary account is available.

#### Scenario: Percentage sum is invalid

- GIVEN `totalCents=1000` and percentages `30,30,30`
- WHEN validation runs
- THEN the system MUST return a validation error and persist nothing

#### Scenario: Remainder lacks primary receiver

- GIVEN `totalCents=1000`, percentages `33,33,33`, and no single primary account
- WHEN validation runs
- THEN the system MUST return a validation error and persist nothing

### Requirement: Smart Splitter Is Unit Verifiable

The system MUST expose the Smart Splitter as unit-testable behavior independent from HTTP and database concerns. Unit tests SHALL verify exact splits, remainder routing, and invalid percentage rejection.

#### Scenario: Pure unit execution

- GIVEN the Smart Splitter unit test suite
- WHEN the algorithm is executed with deterministic inputs
- THEN results are asserted without requiring a database or HTTP server
