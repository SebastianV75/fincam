## Exploration: Smart Splitter — Bootstrap y Arquitectura Inicial

### Current State

Proyecto **greenfield** — no existe `package.json`, código fuente, Dockerfile, test runner, ni repositorio git. El directorio `fincam/` contiene solo:

- `.atl/skill-registry.md` — registro de skills de Gentle AI
- `openspec/config.yaml` — config SDD post-init
- `openspec/specs/` — vacío
- `openspec/changes/` — vacío

No hay stack detectado, no hay pruebas, no hay linter. Se parte de cero.

Stack definido por el usuario:
- **Runtime**: Node.js + TypeScript
- **API**: Express
- **ORM**: Prisma
- **DB**: PostgreSQL (Docker)
- **Tests**: por definir (Jest o Vitest)

Restricciones de dominio:
1. Solo aritmética entera en centavos — ni `float` ni `Decimal` en backend ni DB
2. Toda operación de dinero usa `Prisma.$transaction` (ACID)
3. Data isolation estricta por `userId` en todas las queries
4. Smart Splitter: `floor(total_cents * percentage / 100)`, remainder → `isPrimary=true`

---

### Affected Areas

| Archivo / Módulo | Por qué se ve afectado |
|---|---|
| `src/services/smart-splitter.service.ts` | Núcleo del algoritmo — cálculo entero de splits, asignación de remainder |
| `prisma/schema.prisma` | Modelo de datos: Account, Category, Transaction, SplitAllocation |
| `src/routes/transactions.ts` | Endpoint POST /transactions con split payload |
| `src/controllers/transactions.controller.ts` | Orquestación: validar input → llamar splitter → persistir en $transaction |
| `src/utils/arithmetic.ts` | Helpers de aritmética entera: `sum`, `floorDiv`, validación de porcentajes |
| `tests/unit/services/smart-splitter.service.spec.ts` | Tests del core algorítmico (pure function, sin DB) |
| `tests/integration/transactions.test.ts` | Tests de integración: crear transacción con splits vía HTTP |
| `docker-compose.yml` | DB PostgreSQL para dev y tests |
| `src/middleware/error-handler.ts` | Manejo de errores de validación de splits (porcentajes inválidos, etc.) |

---

### Approaches

#### 1. Enfoque A — Single-Entry Transaction con SplitAllocation (RECOMENDADO)

**Modelo**: Una transacción padre con `amount_cents` total, y N filas `SplitAllocation` hijas, una por cada split.

```
Transaction
├── id, userId, accountId, categoryId, amount_cents, description, date, isSplit
└── SplitAllocation[]
    ├── accountId, categoryId, amount_cents, percentage, isRemainder
```

- **Pros**:
  - Modelo simple, intuitivo para personal finance (no full accounting)
  - Smart Splitter es una función pura independiente → testeable sin DB
  - La transacción padre retiene el monto total para reporting agregado
  - Las SplitAllocation permiten multiples cuentas y categorías por transacción
  - Prisma `$transaction` garantiza atomicidad

- **Cons**:
  - No es double-entry puro — no hay debit/credit explícitos
  - Account.balance_cents requiere mantenerse manualmente (trigger desde $transaction)
  - Para transferencias entre cuentas, se necesitan dos Transaction o un type especial

- **Effort**: Bajo

#### 2. Enfoque B — Full Double-Entry Ledger

**Modelo**: Cada transacción es un header con N `JournalEntry` (debit/credit), siguiendo contabilidad formal.

```
JournalEntry
├── transactionId (FK)
├── accountId, amount_cents, direction (DEBIT | CREDIT)
└── CONSTRAINT: ∑ debits = ∑ credits
```

- **Pros**:
  - Consistencia contable garantizada por constraint
  - Las transferencias entre cuentas son naturales (un debit + un credit)
  - Escalable a reportes contables reales

- **Cons**:
  - Overkill para finanzas personales — el usuario pidió Smart Splitter, no un ERP
  - Mayor complejidad en queries de balance
  - Más boilerplate en controladores y servicios
  - El Smart Splitter requiere lógica extra para generar entries balanceadas
  - Dificulta la explicación al usuario (cada split genera dos entries)

- **Effort**: Alto

#### 3. Enfoque C — Transacción Plana con Split Denormalizado

**Modelo**: Las splits son columnas en la misma tabla Transaction (split1_amount, split1_account, split2_amount, split2_account, etc.)

- **Pros**:
  - Sin joins — query plana
  - Implementación trivial

- **Cons**:
  - Número fijo de splits (no escalable)
  - Rompe normalización
  - Consultas del tipo "splits de una cuenta" son imposibles sin escanear N columnas
  - Violenta el principio de que el modelo de datos refleje el dominio

- **Effort**: Muy Bajo (pero descartado por calidad)

---

### Smart Splitter — Algoritmo

```
function smartSplit(totalCents: number, percentages: number[]): SplitResult[]
  splits = percentages.map(pct => floor(totalCents * pct / 100))
  remainder = totalCents - sum(splits)

  // remainder va a la primera cuenta con isPrimary=true
  primaryIdx = findFirst(isPrimary)
  if remainder ≠ 0 AND primaryIdx existe:
    splits[primaryIdx] += remainder

  return splits
```

**Casos borde identificados**:
| Caso | Input | Resultado esperado |
|---|---|---|
| Suma exacta | $10.00, [30, 30, 40] | [300, 300, 400] ✓ sin remainder |
| Redondeo con remainder | $10.00, [33, 33, 34] | [330, 330, 340] ✓ |
| Redondeo con remainder a primaria | $10.00, [33, 33, 33] | [330, 330, 330] + 10 → [340, 330, 330] ✓ |
| Split único (100%) | $10.00, [100] | [1000] ✓ |
| Porcentajes cero | $10.00, [0, 100] | [0, 1000] ✓ |
| Sin isPrimary | $10.00, [50, 50] sin primary | [500, 500], remainder 0 → no hay primary, se pierde remainder? DECISIÓN PENDIENTE |

---

### Modelo de Datos (Prisma) — Propuesto

```prisma
model User {
  id       String   @id @default(uuid())
  email    String   @unique
  name     String?
  accounts Account[]
  categories Category[]
  transactions Transaction[]
}

model Account {
  id        String   @id @default(uuid())
  userId    String
  user      User     @relation(fields: [userId], references: [id])
  name      String
  type      AccountType @default(CHECKING)
  isPrimary Boolean  @default(false)
  balanceCents Int   @default(0)

  transactions Transaction[]
  splitAllocations SplitAllocation[]

  @@unique([userId, name])
  @@index([userId])
}

model Category {
  id       String   @id @default(uuid())
  userId   String
  user     User     @relation(fields: [userId], references: [id])
  name     String
  type     CategoryType @default(EXPENSE)

  transactions Transaction[]
  splitAllocations SplitAllocation[]

  @@unique([userId, name])
  @@index([userId])
}

model Transaction {
  id          String   @id @default(uuid())
  userId      String
  user        User     @relation(fields: [userId], references: [id])
  accountId   String
  account     Account  @relation(fields: [accountId], references: [id])
  categoryId  String?
  category    Category? @relation(fields: [categoryId], references: [id])
  amountCents Int
  description String?
  date        DateTime @default(now())
  type        TransactionType
  isSplit     Boolean  @default(false)

  splits SplitAllocation[]

  @@index([userId])
  @@index([accountId])
  @@index([date])
}

model SplitAllocation {
  id            String   @id @default(uuid())
  transactionId String
  transaction   Transaction @relation(fields: [transactionId], references: [id])
  accountId     String
  account       Account  @relation(fields: [accountId], references: [id])
  categoryId    String?
  category      Category? @relation(fields: [categoryId], references: [id])
  amountCents   Int
  percentage    Int      // 0-100, guardado para auditoría
  isRemainder   Boolean  @default(false)

  @@index([transactionId])
  @@index([accountId])
}

enum AccountType { CHECKING SAVINGS CREDIT_CARD CASH }
enum CategoryType { INCOME EXPENSE }
enum TransactionType { INCOME EXPENSE TRANSFER }
```

**Restricciones en Prisma (a nivel aplicación ya que Prisma no soporta CHECK constraints nativas)**:
- `percentage BETWEEN 0 AND 100` — validado en servicio
- `amountCents` siempre en centavos, tipo `Int` de Prisma
- `isSplit=true` requiere al menos 1 `SplitAllocation`
- Suma de `SplitAllocation.amountCents` == `Transaction.amountCents` (validado en servicio dentro de $transaction)

---

### Estructura de Carpetas Recomendada

```
src/
├── index.ts                    # Entry point: levanta Express, conecta DB
├── app.ts                      # Express app factory (para tests)
├── config/
│   ├── index.ts                # Env vars tipadas
│   └── database.ts             # PrismaClient singleton
├── routes/
│   ├── index.ts                # Router aggregator
│   ├── accounts.routes.ts
│   ├── categories.routes.ts
│   └── transactions.routes.ts
├── controllers/
│   ├── accounts.controller.ts
│   ├── categories.controller.ts
│   └── transactions.controller.ts
├── services/
│   ├── accounts.service.ts
│   ├── categories.service.ts
│   ├── transactions.service.ts
│   └── smart-splitter.service.ts  # ← core del split
├── middleware/
│   ├── auth.ts
│   ├── error-handler.ts
│   └── validate.ts
├── validators/
│   ├── accounts.validator.ts
│   ├── categories.validator.ts
│   └── transactions.validator.ts
├── types/
│   ├── index.ts
│   └── express.d.ts            # augment Request con user
└── utils/
    ├── arithmetic.ts           # floor, sum, validatePercentages
    └── errors.ts               # AppError, ValidationError

prisma/
├── schema.prisma
└── migrations/

tests/
├── unit/
│   ├── services/
│   │   └── smart-splitter.service.spec.ts
│   └── utils/
│       └── arithmetic.spec.ts
├── integration/
│   ├── accounts.test.ts
│   ├── categories.test.ts
│   └── transactions.test.ts    # ← split creation flow
└── helpers/
    ├── setup.ts                # beforeAll/afterAll — levanta DB, seed
    └── factories.ts            # build entities for tests

docker-compose.yml              # PostgreSQL + pgAdmin (opcional)
Dockerfile                      # multi-stage build
package.json
tsconfig.json
vitest.config.ts (o jest)
.eslintrc.js
.prettierrc
.env.example
```

---

### Boundaries y Responsabilidades

| Capa | Responsabilidad | NO debe hacer |
|---|---|---|
| **Routes** | Definir método + path, attach middleware, delegar a controller | No contiene lógica de negocio |
| **Controllers** | Parsear req, validar shape, llamar service, formatear res, manejar errores http | No accede a DB directamente |
| **Services** | Lógica de negocio, queries Prisma, Smart Splitter, validación de dominio | No sabe de HTTP, no usa req/res |
| **Middleware** | Auth, error handling, validación de schema (Zod) | No contiene lógica de negocio |
| **Validators** | Schemas Zod para cada endpoint | No ejecutan lógica de dominio |
| **Utils** | Funciones puras, helpers matemáticos | No dependen de Prisma ni Express |

---

### Flujo de Creación de Transacción con Split

```
POST /transactions
Body: { accountId, amountCents, description, type, splits: [{ accountId, categoryId, percentage }] }

Controller:
  1. Valida body con Zod
  2. Llama a transactions.createWithSplits(dto)

Service (dentro de $transaction):
  1. Valida que account existe y pertenece al userId
  2. Calcula splits con smartSplitter (función pura)
  3. Crea Transaction padre
  4. Crea SplitAllocation rows
  5. Actualiza balanceCents de cada account involucrada
  6. Commit (o rollback si algo falla)

Controller:
  - 201 Created con transaction + splits
```

---

### Recommendation

**Enfoque A (Single-Entry con SplitAllocation)** es la opción correcta para este proyecto por varias razones:

1. **Alineado con el dominio**: finanzas personales no requieren contabilidad de doble entrada. El usuario quiere saber "a dónde fue mi dinero", no generar un balance general.
2. **Smart Splitter como función pura**: el algoritmo de floor+remainder se测试 sin infraestructura. Cero dependencies.
3. **ACID granular**: Prisma `$transaction` envuelve la operación completa (crear tx + splits + update balances). Si algo falla, todo revierte.
4. **Data isolation natural**: cada query lleva `userId` en el WHERE. Servicios reciben `userId` por parámetro, no de req.
5. **Evolutivo**: si más adelante se necesita doble-entry, las SplitAllocation son conceptualmente similares a JournalEntry rows.

**Decisión sobre "sin isPrimary"**: Si ninguna cuenta tiene `isPrimary=true` y hay remainder, la operación DEBE rechazarse con error 422. Esto fuerza al usuario a designar una cuenta primaria explícitamente.

---

### Stack de Testing

Recomiendo **Vitest** sobre Jest por:
- Tipado nativo con TypeScript
- `vitest --watch` instantáneo
- Compatibilidad con ESM sin configuración extra
- API compatible con Jest (facilita migración si es necesario)

Para integración: usar `testcontainers` (PostgreSQL en Docker) o una DB dedicada en `docker-compose.test.yml`. Recomiendo lo segundo por simplicidad inicial.

---

### Risks

| Riesgo | Impacto | Mitigación |
|---|---|---|
| **Auth no definida** | No se puede implementar data isolation real | Decidir JWT vs sesión antes de implementar. Usar `req.user.id` como placeholder con middleware mockeable |
| **Balance drift en Account.balanceCents** | Si una transacción falla a medias, el balance puede quedar inconsistente | Siempre usar `$transaction`. Opcional: job de reconciliación periódica |
| **Sin primary account en split con remainder** | El algoritmo no sabría dónde asignar el remanente | Rechazar con 422 si hay remainder y no hay primary. Validar en servicio ANTES de crear la tx |
| **Porcentajes que no suman 100** | El usuario puede mandar 30+30+30 = 90% | Decisión: ¿rechazar o permitir? Permitir con remainder implícito es confuso. **Rechazar** si suma ≠ 100. El remainder se calcula por redondeo, no por déficit de porcentaje |
| **Prisma schema sin migraciones seed** | No hay datos iniciales para desarrollo | Incluir seed script con accounts/categories por defecto |
| **Tests de integración sin isolation** | Tests pueden pisarse entre sí | Cada test suite usa su propio `$transaction` y rollback al final, o DB efímera por suite |
| **Smart Splitter con 0 splits** | Transacción marcada isSplit=true sin splits → contradicción | Validar en servicio: isSplit requiere ≥ 1 split allocation |
| **Multiples cuentas primary** | Ambigüedad sobre dónde va el remainder | Validar que exista exactamente UNA cuenta isPrimary por usuario |
| **Overflow de enteros** | JavaScript safe integer: 2^53 - 1. En centavos, ~90 billones USD — improbable pero posible | Documentar límite. Prisma Int (PostgreSQL integer) es 32-bit signed: ±2.1B centavos = ±$21M. **Usar BigInt en Prisma** (`Int64`) para accounts grandes o aceptar límite |
| **Expresiones regulares / sanitización** | Inyección no es riesgo real con Prisma parameterized queries, pero XSS en description sí | Sanitizar output en controller |

---

### Ready for Proposal

**Sí** — la exploración está completa. Todas las decisiones clave tienen análisis de tradeoffs y opciones recomendadas. El orquestrador puede proceder a `sdd-propose` con confianza.

Las preguntas que deben resolverse en la propuesta:
1. ¿JWT o sesión para auth? (placeholder mientras tanto)
2. Límite de `amountCents`: ¿Int32 de Prisma o BigInt?
3. ¿Vitest o Jest?
4. ¿docker-compose.test.yml separado o testcontainers?
