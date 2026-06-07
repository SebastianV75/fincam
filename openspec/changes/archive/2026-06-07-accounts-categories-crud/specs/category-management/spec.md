# Category Management Specification

## Purpose

Manage user-owned transaction categories through verifiable CRUD behavior.

## Requirements

### Requirement: User-scoped category CRUD

The system MUST create, list, fetch, update, and delete `Category` records only within the provided `userId` scope. Create and update operations SHALL accept `name` and `type`. Reads or mutations for a category not owned by that `userId` MUST be rejected.

#### Scenario: Create and read an owned category

- GIVEN a valid `userId` and a new category payload
- WHEN the client creates the category and later requests list or detail for the same `userId`
- THEN the system returns the persisted category inside that user's scope

#### Scenario: Reject cross-user access

- GIVEN an existing category owned by another `userId`
- WHEN a client tries to fetch, update, or delete it with a different `userId`
- THEN the system rejects the operation

### Requirement: Per-user uniqueness and valid type transitions

The system MUST enforce unique `Category.name` per `userId`. The system MUST accept only `INCOME` or `EXPENSE` as `type` values on create or update. Requests that duplicate a name for the same user or provide an invalid type MUST be rejected.

#### Scenario: Update category with a valid type

- GIVEN an owned category and a payload using `INCOME` or `EXPENSE`
- WHEN the client updates the category
- THEN the system persists the new values

#### Scenario: Reject duplicate name or invalid type

- GIVEN a user who already owns a category with the target name or sends a type outside the allowed enum
- WHEN the client creates or updates the category
- THEN the system rejects the request

### Requirement: Safe category deletion

The system MUST reject deletion when the category is referenced by any `Transaction` or `SplitAllocation`. The system SHALL delete the category when no such dependencies exist.

#### Scenario: Delete an unused category

- GIVEN an owned category with no related transactions or split allocations
- WHEN the client deletes the category
- THEN the system removes it successfully

#### Scenario: Block deletion with dependencies

- GIVEN an owned category referenced by a transaction or split allocation
- WHEN the client deletes the category
- THEN the system rejects the request with a conflict result
