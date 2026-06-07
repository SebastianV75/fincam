# Exploration: CRUD de Cuentas y Categorías

## Estado Actual

El backend ya está bootstrappeado con Express + TypeScript + Prisma + Vitest dentro de la arquitectura `routes → controllers → services`. Existe un cambio completado (`smart-splitter-bootstrap`) que dejó:

- **Prisma schema** con `Account`, `Category`, `User`, `Transaction`, `SplitAllocation` — los modelos `Account` y `Category` ya tienen `@@unique([userId, name])`, `@@unique([id, userId])`, e `@@index([userId])`.
- **Patrón de capas** definido en `transactions.*`: cada recurso se estructura como `routes(factory) → controller(class) → service(class)`.
- **Manejo de errores** unificado: `AppError` base y `ValidationError` con `statusCode` que el error handler global en `app.ts` captura.
- **Ownership check** ya implementado en `TransactionsService.assertTargetOwnership()` — demuestra el patrón de validar que una cuenta/categoría pertenece al `userId`.
- **Monetary writes** ocurren dentro de `Prisma.$transaction` para atomicidad.
- **Tests**: 9 unit tests pasando (splitter + transactions service), 1 integration test skipeado.
- **Un commit**: `feat(bootstrap): initialize backend foundation`.

### Lo que NO existe hoy

- Endpoints CRUD para `Account` o `Category` (solo se usan indirectamente vía split transactions).
- Lógica de actualización o borrado de cuentas/categorías.
- Manejo de `isPrimary` como invariante de dominio (solo existe como flag en el schema).
- Middleware de autenticación — el `userId` se pasa en `req.body`.
- Actualización de `Account.balanceCents` — el campo existe en el schema pero nunca se escribe desde el bootstrap.

---

## Áreas Afectadas

| Archivo | Por qué |
|---------|---------|
| `prisma/schema.prisma` | **No se toca**. Los modelos ya están definidos con las constraints necesarias. Solo se requiere migrate. |
| `src/app.ts` | Montar los nuevos routers: `app.use('/accounts', ...)` y `app.use('/categories', ...)`. |
| `src/routes/accounts.routes.ts` | **Crear**. Sigue el patrón de `transactions.routes.ts`. |
| `src/routes/categories.routes.ts` | **Crear**. Sigue el patrón de `transactions.routes.ts`. |
| `src/controllers/accounts.controller.ts` | **Crear**. Parseo de request/response para Account. |
| `src/controllers/categories.controller.ts` | **Crear**. Parseo de request/response para Category. |
| `src/services/accounts.service.ts` | **Crear**. Lógica de negocio: crear, listar, obtener, actualizar, borrar con reglas de dominio. |
| `src/services/categories.service.ts` | **Crear**. Análogo para categorías. |
| `src/types/accounts.ts` | **Crear** (opcional). Tipos específicos si se necesitan más allá de los de Prisma. |
| `src/types/categories.ts` | **Crear** (opcional). Análogo. |
| `tests/unit/services/accounts.service.spec.ts` | **Crear**. Tests unitarios del service de cuentas. |
| `tests/unit/services/categories.service.spec.ts` | **Crear**. Tests unitarios del service de categorías. |
| `tests/integration/accounts.crud.spec.ts` | **Crear** (diferido). Test de integración contra DB real. |
| `tests/integration/categories.crud.spec.ts` | **Crear** (diferido). Análogo. |

---

## Enfoques Posibles

### Enfoque A: Archivos separados por recurso (recomendado)

Cada recurso (accounts, categories) tiene su propio trío `routes/controller/service`, más archivo de tipos si aplica.

```
src/
  routes/
    accounts.routes.ts
    categories.routes.ts
  controllers/
    accounts.controller.ts
    categories.controller.ts
  services/
    accounts.service.ts
    categories.service.ts
  types/
    accounts.ts
    categories.ts
```

| Aspecto | Detalle |
|---------|---------|
| Pros | Sigue EXACTAMENTE el patrón existente. Fácil de entender y aprender. Cada archivo es pequeño y enfocado. Extensible a future resources. |
| Cons | Duplicación menor de boilerplate en los controllers (parseo similar). |
| Esfuerzo | Bajo-Medio. La mayoría del código es CRUD estándar. |

### Enfoque B: Clase base CRUD compartida

Un `BaseCrudService<T>` genérico que `AccountService` y `CategoryService` extienden.

| Aspecto | Detalle |
|---------|---------|
| Pros | DRY. Menos líneas totales. |
| Cons | Abstracción prematura para solo 2 recursos. Dificulta agregar validación específica por recurso. El usuario quiere aprender — la abstracción esconde los patrones. |
| Esfuerzo | Medio. Requiere diseñar la abstracción + implementar los casos concretos. |

### Enfoque C: Todo en un solo archivo por capa

Un solo `accounts.routes.ts` y un solo `categories.routes.ts` pero un `controllers/resources.controller.ts` compartido.

| Aspecto | Detalle |
|---------|---------|
| Pros | Menos archivos. |
| Cons | El controller compartido se enreda con lógica condicional. Viola el principio de responsabilidad única. Dificulta el testing. |
| Esfuerzo | Bajo (implementar) pero alto (mantener/testear). |

---

## Reglas de Dominio Mínimas

### Accounts

| Regla | Comportamiento |
|-------|---------------|
| **Unicidad por usuario** | `@@unique([userId, name])` en Prisma → rechazar con `ValidationError` si ya existe un Account con ese `userId` + `name`. |
| **isPrimary: máximo uno** | Solo puede haber UNA cuenta primaria por usuario. Si se crea/actualiza una con `isPrimary: true`, desmarcar cualquier primary existente. Usar `$transaction` para evitar race conditions. |
| **isPrimary: borrado** | Si se borra la cuenta primaria y no queda ninguna, **permitirlo**. La validación de "necesito primary" es del splitter, no del CRUD. |
| **Ownership** | Toda operación sobre un Account debe verificar `userId`. Usar `findFirst({ where: { id, userId } })` antes de mutar. |
| **Borrado con transacciones** | Si el Account tiene `Transaction[]` o `SplitAllocation[]` relacionados, RECHAZAR el borrado con `ConflictError` (409). Usar `include: { _count: { select: { transactions: true, splitAllocations: true } } }`. |
| **balanceCents** | El campo existe pero NO se actualiza en este CRUD. Las transacciones futuras se encargarán. Mantenerlo como `0` por ahora. |

### Categories

| Regla | Comportamiento |
|-------|---------------|
| **Unicidad por usuario** | Mismo patrón que Account: `@@unique([userId, name])`. |
| **Ownership** | Mismo patrón: verificar `userId + id` antes de mutar. |
| **type** | Se crea con `INCOME` o `EXPENSE`. Validar contra el enum de Prisma. |
| **Borrado con transacciones** | Si la Category tiene `Transaction[]` o `SplitAllocation[]` relacionados, RECHAZAR. |
| **Relación opcional** | `categoryId` en Transaction es opcional → una categoría puede borrarse incluso si hay transacciones sin categoría. Pero si hay transacciones CON esa categoría, bloquear. |

### Endpoints Propuestos

```
GET    /api/accounts?userId=xxx          → listar cuentas del usuario
GET    /api/accounts/:id?userId=xxx      → obtener una cuenta (ownership check)
POST   /api/accounts                     → crear cuenta
PATCH  /api/accounts/:id                 → actualizar cuenta
DELETE /api/accounts/:id                 → borrar cuenta (con restricciones)

GET    /api/categories?userId=xxx        → listar categorías del usuario
GET    /api/categories/:id?userId=xxx    → obtener una categoría
POST   /api/categories                   → crear categoría
PATCH  /api/categories/:id               → actualizar categoría
DELETE /api/categories/:id               → borrar categoría
```

Nota: el `userId` viaja en `body` para `POST` y en `query` para `GET`, consistente con la ausencia de auth middleware. Cuando llegue auth real, vendrá del token.

### Nuevo Error: `ConflictError` (409)

Hoy existe `AppError` (500) y `ValidationError` (400). Para borrados bloqueados por datos relacionados, se necesita un `ConflictError` con `statusCode = 409`.

```
src/errors/app-error.ts
  → agregar ConflictError extends AppError { constructor(message, details?) }
```

### Consideración especial: Race condition en isPrimary

Si dos requests concurrentes intentan marcar cuentas diferentes como `isPrimary: true`, ambas pueden leer que no hay primary y crear dos. Soluciones:

1. **Corto plazo**: Usar `prisma.$transaction` con una lectura + escritura dentro del mismo callback. Esto serializa las operaciones.
2. **Largo plazo**: Agregar un partial unique index en PostgreSQL (`CREATE UNIQUE INDEX unique_primary_per_user ON "Account" ("userId") WHERE "isPrimary" = true`). Prisma no lo soporta nativamente — requeriría raw SQL o custom migration.

Para este CRUD, la opción (1) es suficiente.

---

## Recomendación

**Enfoque A — archivos separados por recurso.**

Razones:
1. Es el **mismo patrón** que ya existe en `transactions.*` — el usuario aprende viendo cómo se replica y adapta.
2. **Cada archivo es pequeño, testeable y enfocado** en una responsabilidad.
3. El esfuerzo es bajo porque el CRUD de cuentas/categorías es más simple que el split transaction (no hay algoritmo puro, no hay `$transaction` compleja).
4. Permite introducir conceptos progresivamente: primero la estructura de capas, luego las reglas de dominio (isPrimary), luego las restricciones de borrado, luego concurrencia.
5. Cuando aparezca un tercer recurso, se puede evaluar si extraer un base CRUD. Ahora sería prematuro.

**Orden de implementación sugerido:**

1. `ConflictError` en `errors/app-error.ts`
2. `AccountsService` completo con tests unitarios (TDD)
3. `AccountsController` y `AccountsRoutes`
4. Montar en `app.ts` y probar manualmente
5. Repetir 2-4 para `CategoriesService/Controller/Routes`
6. Ejecutar suite completa y verificar que nada se rompió

---

## Riesgos

| Riesgo | Impacto | Mitigación |
|--------|---------|------------|
| **Race condition en isPrimary** | Dos cuentas primarias para un usuario | Usar `$transaction` con orden estricto (primero desmarcar, luego marcar). Mediano plazo: partial unique index. |
| **balanceCents nunca se actualiza** | El campo existe pero es 0 siempre — confunde al consumidor de la API | Documentar en el README que balance se actualizará en un cambio futuro de transacciones. No tocar el campo ahora. |
| **Sin autenticación real** | El userId viaja en body/query — cualquiera puede suplantar | Aceptado como deuda técnica. El diseño ya considera `userId` como parte de TODAS las queries. Cuando llegue auth, solo cambia de dónde se extrae. |
| **Prisma schema tiene @@unique([id, userId])** | Si no se incluye userId en el WHERE de DELETE/UPDATE, puede romper la constraint compuesta | Siempre incluir `id + userId` en los `findFirst`, `update`, `delete` de Prisma. |
| **Borrado sin verificar constraints primero** | Prisma lanza error 500 genérico en lugar de un 409 legible | Hacer `findFirst` con `include: { _count }` antes de borrar. Si `_count > 0`, lanzar `ConflictError`. |
| **La relación Account→Transaction usa composite FK** | No se puede borrar un Account sin considerar la relación con Transaction | El `onDelete` por defecto de Prisma es `Restrict` — lanzará error. Mejor hacer el check explícito con `_count` y dar un error 409 claro. |

---

## Ready for Proposal

**Sí**, la exploración está completa y hay suficiente claridad para pasar a la fase de propuesta (`sdd-propose`).

Lo que el orquestrador debería comunicar al usuario:
- El código actual ya tiene `Account` y `Category` en el schema de Prisma, así que no hay cambios de modelo.
- La arquitectura `routes → controllers → services` se replica sin modificaciones al patrón existente.
- El mayor desafío técnico es el manejo correcto de `isPrimary` con concurrencia.
- El `balanceCents` en Account existe pero no se actualiza — es deuda técnica consciente que se resolverá en un cambio futuro.
- Se recomienda abordar Accounts y Categories como dos sub-cambios independientes dentro del mismo SDD change, cada uno con su propio ciclo TDD.
