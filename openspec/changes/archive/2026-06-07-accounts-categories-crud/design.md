# Design: Accounts & Categories CRUD

Se añadirá CRUD REST para `Account` y `Category` siguiendo el patrón real del proyecto (`routes → controllers → services` + Prisma). El diseño mantiene ownership por `userId`, usa transacciones Prisma sólo donde hay invariantes multi-query (`isPrimary`) y responde con errores explícitos para duplicados y deletes bloqueados.

## Technical Approach

Se crearán recursos separados `/accounts` y `/categories`. Las rutas sólo mapearán verbos; los controllers validarán/parsing de `userId`, params y body; los services concentrarán ownership, unicidad, dependencias y acceso Prisma. `POST/PATCH` recibirán `userId` en body; `GET/DELETE`, en query, para no introducir auth middleware nuevo en este cambio.

## Architecture Decisions

| Decision | Choice | Alternatives considered | Rationale |
|---|---|---|---|
| Resource split | archivos separados por recurso | controller/service genérico | Sigue el patrón propuesto y mantiene bounded contexts chicos. |
| Ownership lookup | `where: { id, userId }` y 404 si no existe | 403 explícito | Evita filtrar existencia cross-user y aprovecha `@@unique([id,userId])`. |
| Duplicate handling | mapear `P2002` y conflictos lógicos a `ConflictError` 409 | dejar 500 Prisma | La spec exige rechazo verificable de duplicados y deletes con deps. |
| Primary invariant | `prisma.$transaction` para unset + create/update primary | updates sueltos | Garantiza un solo `isPrimary=true` por usuario sin estados intermedios. |
| Delete policy | bloquear si hay `Transaction` o `SplitAllocation`; no reassignment automático | cascade delete; auto-promote otra cuenta | Protege integridad y evita reglas implícitas fuera de spec. |

## Data Flow

```text
POST/PATCH /accounts ─► AccountsController ─► AccountsService
                                           ├─ validate DTO
                                           ├─ prisma.$transaction(if isPrimary=true)
                                           │    ├─ unset previous primary by userId
                                           │    └─ create/update target account
                                           └─ map Prisma/domain errors to AppError

DELETE /accounts/:id ─► service checks {id,userId}
                     ├─ count Transaction + SplitAllocation refs
                     └─ delete or throw ConflictError
```

## File Changes

| File | Action | Description |
|---|---|---|
| `src/app.ts` | Modify | Montar `/accounts` y `/categories`. |
| `src/errors/app-error.ts` | Modify | Agregar `ConflictError` y `NotFoundError`. |
| `src/routes/accounts.routes.ts` | Create | `GET /`, `GET /:id`, `POST /`, `PATCH /:id`, `DELETE /:id`. |
| `src/routes/categories.routes.ts` | Create | CRUD REST de categorías. |
| `src/controllers/accounts.controller.ts` | Create | Parseo de query/body/params y responses 200/201/204. |
| `src/controllers/categories.controller.ts` | Create | Parseo de DTOs y delegación. |
| `src/services/accounts.service.ts` | Create | CRUD, ownership, duplicados, `isPrimary`, delete guard. |
| `src/services/categories.service.ts` | Create | CRUD, ownership, type validation, delete guard. |
| `src/types/accounts.ts` | Create | DTOs request/response de cuentas. |
| `src/types/categories.ts` | Create | DTOs request/response de categorías. |
| `tests/unit/services/accounts.service.spec.ts` | Create | Casos de primary, duplicados, ownership y delete guard. |
| `tests/unit/services/categories.service.spec.ts` | Create | Casos de tipo, duplicados, ownership y delete guard. |
| `tests/integration/accounts.routes.spec.ts` | Create | Casos HTTP críticos con Prisma real. |
| `tests/integration/categories.routes.spec.ts` | Create | Casos HTTP críticos con Prisma real. |

## Interfaces / Contracts

```ts
export interface AccountWriteDto { userId: string; name: string; type: 'CHECKING'|'SAVINGS'|'CREDIT_CARD'|'CASH'; isPrimary?: boolean; }
export interface AccountDto extends AccountWriteDto { id: string; balanceCents: number; isPrimary: boolean; }
export interface CategoryWriteDto { userId: string; name: string; type: 'INCOME'|'EXPENSE'; }
export interface CategoryDto extends CategoryWriteDto { id: string; }
```

Endpoints:
- `GET /accounts?userId=` / `GET /accounts/:id?userId=`
- `POST /accounts`, `PATCH /accounts/:id`, `DELETE /accounts/:id?userId=`
- mismo shape para `/categories`

## Testing Strategy

| Layer | What to Test | Approach |
|---|---|---|
| Unit | `find-by-user`, 404 cross-user, `P2002→409`, `isPrimary` atomic path, delete blockers | Vitest con Prisma mockeado, igual al estilo de `transactions.service.spec.ts`. |
| Integration | status codes, payload mapping, primary switch real, delete with deps | Vitest + app real + Prisma sobre DB de test; seed mínimo por caso. |

## Migration / Rollout

No migration requerida: el schema actual ya soporta `Account`, `Category`, `Transaction` y `SplitAllocation`. Sólo se agregan capas HTTP/servicio y tests.

## Open Questions

- [ ] Confirmar si los tests de integración agregan dependencia HTTP (`supertest`) o usan `fetch` contra servidor efímero; no bloquea el diseño.
