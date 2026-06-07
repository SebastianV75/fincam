# Account Management Specification

## Purpose

Manage user-owned financial accounts through verifiable CRUD behavior.

## Requirements

### Requirement: User-scoped account CRUD

The system MUST create, list, fetch, update, and delete `Account` records only within the provided `userId` scope. Create and update operations SHALL accept `name`, `type`, and `isPrimary`. Reads or mutations for an account not owned by that `userId` MUST be rejected.

#### Scenario: Create and read an owned account

- GIVEN a valid `userId` and a new account payload
- WHEN the client creates the account and later requests list or detail for the same `userId`
- THEN the system returns the persisted account inside that user's scope

#### Scenario: Reject cross-user access

- GIVEN an existing account owned by another `userId`
- WHEN a client tries to fetch, update, or delete it with a different `userId`
- THEN the system rejects the operation

### Requirement: Per-user uniqueness and primary invariants

The system MUST enforce unique `Account.name` per `userId`. The system MUST allow at most one `isPrimary=true` account per user. Creating or updating an account as primary SHALL atomically unset any previous primary account for that same user.

#### Scenario: Promote one account to primary

- GIVEN a user with one current primary account and another owned account
- WHEN the second account is created or updated with `isPrimary=true`
- THEN the second account becomes primary and the previous primary becomes `isPrimary=false`

#### Scenario: Reject duplicate account name

- GIVEN a user who already owns an account named `Wallet`
- WHEN the same user creates or renames another account to `Wallet`
- THEN the system rejects the request as a duplicate

### Requirement: Safe account deletion

The system MAY delete a primary account when it has no dependencies. The system MUST reject deletion when the account is referenced by any `Transaction` or `SplitAllocation`.

#### Scenario: Delete an unused account

- GIVEN an owned account with no related transactions or split allocations
- WHEN the client deletes the account
- THEN the system removes it successfully

#### Scenario: Block deletion with dependencies

- GIVEN an owned account referenced by a transaction or split allocation
- WHEN the client deletes the account
- THEN the system rejects the request with a conflict result
