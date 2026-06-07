# Proposal: Accounts & Categories CRUD

El cambio implementa endpoints REST para operaciones CRUD sobre cuentas y categorías financieras, manteniendo separación estricta de dominios y propiedad de datos por usuario (`userId`).

## Intent

Proveer la interfaz API completa para gestionar Accounts y Categories, habilitando la actualización, creación y eliminación segura sin corromper transacciones relacionadas o balances.

## Scope

### In Scope
- Creación de endpoints CRUD estándar para `Account` y `Category`.
- Arquitectura en capas `routes` → `controllers` → `services` separados por recurso (Enfoque A).
- Validaciones de negocio: `ConflictError` (409) para eliminación con dependencias, unicidad por nombre+usuario y consistencia del flag `isPrimary`.
- Tests unitarios de servicios.

### Out of Scope
- Autenticación real (el `userId` se recibirá mockeado temporalmente por request body/query; deuda técnica).
- Actualización directa del `balanceCents` en el CRUD (se omite su actualización directa).
- Tests de integración de endpoints (diferidos).

## Capabilities

### New Capabilities
- `account-management`: Gestión completa de cuentas (Account) incluyendo toggle transaccional de estado `isPrimary`.
- `category-management`: Gestión de categorías de transacciones (Category) y validación de tipos `INCOME/EXPENSE`.

### Modified Capabilities
- None

## Approach

Implementar servicios dedicados (`AccountsService`, `CategoriesService`) y controladores que sigan el patrón establecido en `transactions`. 
Se gestionará la unicidad de cuenta primaria usando `Prisma.$transaction` para asegurar operaciones atómicas. Se introducirá `ConflictError` en `src/errors/app-error.ts` si se intentan borrar registros atados a `Transaction` o `SplitAllocation`.

## Affected Areas

| Area | Impact | Description |
|------|--------|-------------|
| `src/app.ts` | Modified | Montar nuevos routers `/accounts` y `/categories`. |
| `src/errors/app-error.ts` | Modified | Añadir `ConflictError` (409) para manejar borrados bloqueados. |
| `src/routes/*` | New | Rutas CRUD: `accounts.routes.ts` y `categories.routes.ts`. |
| `src/controllers/*` | New | Controladores de request/response. |
| `src/services/*` | New | Lógica de negocio (CRUD operations, ownership). |
| `tests/unit/services/*` | New | Pruebas unitarias de cuentas y categorías. |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Race condition mark-primary | Low | Usar Prisma `$transaction` con un orden estricto de queries. |
| Borrar con deps huerfanas | Med | Validar contra relations `Transaction[]` / `SplitAllocation[]` devolviendo 409. |
| Composite unique failure | Med | Siempre forzar inclusión de `userId` junto a `id` en todos los WHERE. |

## Rollback Plan

Revertir commit con los nuevos endpoints y remover los mapeos en `src/app.ts`. Como no hay migración de esquema asociada, el rollback de BD no es necesario.

## Dependencies

- Ninguna externa. El Prisma schema actual ya posee los `@@unique` necesarios.

## Success Criteria

- [ ] Endpoints para Account y Category (GET, GET by ID, POST, PATCH, DELETE) responden correctamente.
- [ ] No es posible que un usuario acceda, modifique o borre recursos de otro `userId`.
- [ ] Borrar cuenta/categoría con transacciones asociadas es denegado con 409 Conflict.
- [ ] Sólo puede existir un máximo de una cuenta `isPrimary` activa por usuario a la vez.
