# Tasks: Accounts & Categories CRUD

## Review Workload Forecast

| Field | Value |
|---|---|
| Estimated changed lines | 450-700 |
| 400-line budget risk | High |
| Chained PRs recommended | Yes |
| Suggested split | PR1 accounts domain/tests → PR2 categories domain/tests → PR3 HTTP integration wiring |
| Delivery strategy | feature-branch-chain |
| Chain strategy | feature-branch-chain |

Decision needed before apply: No
Chained PRs recommended: Yes
Chain strategy: feature-branch-chain
400-line budget risk: High

### Suggested Work Units

| Unit | Goal | Likely PR | Notes |
|---|---|---|---|
| 1 | Accounts service + unit tests | PR 1 | Ownership, duplicates, primary invariant |
| 2 | Categories service + unit tests | PR 2 | Ownership, type validation, delete guards |
| 3 | Routes/controllers/app wiring + optional integration tests | PR 3 | HTTP mapping and end-to-end behavior |

## Phase 1: Domain errors and DTOs

- [x] 1.1 Modify `src/errors/app-error.ts` to add `ConflictError` and `NotFoundError` with HTTP-safe status mapping.
- [x] 1.2 Create `src/types/accounts.ts` with write/read DTOs and `userId`-scoped query shapes.
- [x] 1.3 Create `src/types/categories.ts` with write/read DTOs and enum-safe category contracts.

## Phase 2: Accounts domain

- [x] 2.1 RED: create `tests/unit/services/accounts.service.spec.ts` for create/list/detail/update/delete, duplicate names, cross-user access, and primary switching.
- [x] 2.2 GREEN: create `src/services/accounts.service.ts` with `where: { id, userId }`, duplicate handling, and delete blockers.
- [x] 2.3 GREEN: implement `isPrimary` create/update path in `src/services/accounts.service.ts` using `Prisma.$transaction` to unset previous primary atomically.
- [x] 2.4 REFACTOR: normalize Prisma/domain error mapping in `src/services/accounts.service.ts` without changing test behavior.

## Phase 3: Categories domain

- [x] 3.1 RED: create `tests/unit/services/categories.service.spec.ts` for create/list/detail/update/delete, invalid type, duplicate names, and cross-user access.
- [x] 3.2 GREEN: create `src/services/categories.service.ts` with ownership, enum validation, duplicate handling, and delete blockers.
- [ ] 3.3 REFACTOR: extract shared validation or Prisma error helpers only if duplication is real after tests pass.

## Phase 4: HTTP wiring

- [x] 4.1 Create `src/controllers/accounts.controller.ts` and `src/routes/accounts.routes.ts` for CRUD request parsing and response codes.
- [x] 4.2 Create `src/controllers/categories.controller.ts` and `src/routes/categories.routes.ts` for CRUD request parsing and response codes.
- [x] 4.3 Modify `src/app.ts` to mount `/accounts` and `/categories` while preserving current bootstrap routes.

## Phase 5: Verification

- [x] 5.1 Add or update integration coverage in `tests/integration/accounts.routes.spec.ts` and `tests/integration/categories.routes.spec.ts`, or document explicit deferral if not implemented in this slice.
- [x] 5.2 Run unit tests, typecheck, and build; map failures back to spec scenarios for account-management and category-management.
- [x] 5.3 Verify every query/mutation remains scoped by `userId` and that delete conflicts return 409 consistently.
