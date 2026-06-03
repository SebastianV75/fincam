# Tasks: Smart Splitter Bootstrap

## Review Workload Forecast

| Field | Value |
|---|---|
| Estimated changed lines | 500-800 |
| 400-line budget risk | High |
| Chained PRs recommended | Yes |
| Suggested split | PR1 foundation → PR2 Prisma/domain → PR3 splitter/tests/wiring |
| Delivery strategy | ask-on-risk |
| Chain strategy | pending |

Decision needed before apply: Yes
Chained PRs recommended: Yes
Chain strategy: pending
400-line budget risk: High

### Suggested Work Units

| Unit | Goal | Likely PR | Notes |
|---|---|---|---|
| 1 | Bootstrap runtime and tooling | PR 1 | package.json, tsconfig, app entry, test config |
| 2 | Model DB and domain contracts | PR 2 | docker-compose, Prisma schema, domain types |
| 3 | TDD + Smart Splitter + minimal route | PR 3 | RED/GREEN/REFACTOR, service, controller, route |

## Phase 1: Foundation

- [x] 1.1 Create `package.json` with scripts for `dev`, `build`, `test`, `prisma:generate`, `prisma:migrate`.
- [x] 1.2 Create `tsconfig.json` and test config (`vitest.config.ts` or equivalent) for `src/` and `tests/`.
- [x] 1.3 Create `src/app.ts` and `src/index.ts` with minimal Express bootstrap and health/root wiring.

## Phase 2: Infrastructure and Domain

- [x] 2.1 Create `docker-compose.yml` with PostgreSQL 16 plus default `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`.
- [x] 2.2 Create `prisma/schema.prisma` with `User`, `Account`, `Category`, `Transaction`, `SplitAllocation` and mandatory `userId` relations.
- [x] 2.3 Create `src/types/smart-splitter.ts` and shared domain error/types file for cents-only contracts and validation outputs.
- [x] 2.4 Define transaction persistence contract in `src/services/transactions.service.ts` around `Prisma.$transaction` without full feature wiring yet.

## Phase 3: TDD Smart Splitter

- [x] 3.1 RED: create `tests/unit/services/smart-splitter.service.spec.ts` for exact split, remainder to primary, invalid percentage sum.
- [x] 3.2 GREEN: create `src/services/smart-splitter.service.ts` to satisfy spec scenarios with `floor` and deterministic remainder routing.
- [x] 3.3 REFACTOR: extract validation/helpers inside `src/services/smart-splitter.service.ts` or adjacent utility file without changing behavior.
- [x] 3.4 Add test for invalid primary remainder receiver case if required by spec before persistence wiring.

## Phase 4: Minimal HTTP Wiring

- [x] 4.1 Create `src/controllers/transactions.controller.ts` to validate request shape and delegate split creation.
- [x] 4.2 Create `src/routes/transactions.routes.ts` with `POST /transactions/split` and mount it from `src/app.ts`.
- [x] 4.3 Complete `src/services/transactions.service.ts` to call splitter, enforce `userId`, and persist `Transaction` + `SplitAllocation[]` atomically.

## Phase 5: Verification and Cleanup

- [x] 5.1 Run unit tests and make failures map back to spec scenarios.
- [x] 5.2 Add one integration-test placeholder file `tests/integration/transactions.split.spec.ts` or document its deferral explicitly.
- [x] 5.3 Verify generated files match proposal/design and remove dead bootstrap code if introduced.
