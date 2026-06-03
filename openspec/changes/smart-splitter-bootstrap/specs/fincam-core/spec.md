# Fincam Core Specification

## Purpose

Define backend bootstrap and the base financial persistence model for exact-money personal finance workflows.

## Requirements

### Requirement: Backend Bootstrap Baseline

The system MUST provide a backend bootstrap with Node.js, TypeScript, Express, Prisma, PostgreSQL, and a runnable test command so core financial behavior can be executed and verified consistently.

#### Scenario: Service boots with configured dependencies

- GIVEN the project is initialized from this change
- WHEN the backend service starts with valid configuration
- THEN the HTTP application, Prisma client, and database connection are available

### Requirement: Financial Entities Are User Scoped

The system MUST persist `Account`, `Category`, and `Transaction` with mandatory `userId`. Monetary values MUST be stored only as whole cents. Transaction writes MUST execute atomically. The transaction record SHALL remain compatible with a future double-entry ledger by preserving a parent transaction plus split rows that can map to balanced journal lines later.

#### Scenario: Valid user-scoped records persist

- GIVEN a user creates an account, category, and transaction with integer cents
- WHEN the persistence layer saves them
- THEN each record stores `userId` and the transaction is committed atomically

#### Scenario: Missing user scope is rejected

- GIVEN an account, category, or transaction payload without `userId`
- WHEN persistence is requested
- THEN the system MUST reject the operation before commit

#### Scenario: Non-integer money is rejected

- GIVEN a transaction or split amount that is not a whole cent value
- WHEN validation runs
- THEN the system MUST reject the operation before persistence
