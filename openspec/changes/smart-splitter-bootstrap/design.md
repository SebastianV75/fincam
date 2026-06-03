# Design: Smart Splitter Bootstrap

Proyecto greenfield: no existe código de aplicación todavía. Este diseño define un bootstrap mínimo y coherente para Node.js/TypeScript/Express + Prisma/PostgreSQL, manteniendo el Smart Splitter como dominio puro y la persistencia monetaria como operación transaccional.

## Technical Approach

Se implementará una API Express mínima con capas `routes → controllers → services`. El algoritmo Smart Splitter vivirá en `services` como función pura sin dependencias de HTTP ni Prisma. La persistencia usará Prisma sobre PostgreSQL 16 y TODA escritura monetaria ocurrirá dentro de `Prisma.$transaction`. El modelo será `Transaction` padre + `SplitAllocation[]` hijas para mantener compatibilidad futura con un ledger de doble entrada sin introducir esa complejidad ahora.

## Architecture Decisions

| Decision | Choice | Alternatives considered | Rationale |
|---|---|---|---|
| Monetary representation | `amountCents` entero en todas las capas | `float`, `Decimal` | Evita drift; cumple la restricción de exactitud. |
| Transaction model | `Transaction` + `SplitAllocation[]` + `userId` obligatorio | transacción plana; ledger double-entry completo | Permite splits auditables hoy y mapping a journal lines mañana. |
| Split execution boundary | algoritmo puro + persistencia aparte | mezclar cálculo con Prisma/controller | Hace TDD real y reduce acoplamiento. |
| Monetary writes | `Prisma.$transaction` para create transaction + create splits | escrituras separadas | Evita estados parciales en balances y splits. |
| Remainder rule | `floor(total * pct / 100)` + remanente a única cuenta primaria | round tradicional; distribuir remanente entre varias | Regla determinística, auditable y alineada a la spec. |

## Data Flow

```text
POST /transactions/split
   │
   ▼
Route ──► Controller ──► TransactionService
                         │
                         ├─ validate userId, percentages=100, integer cents
                         ├─ SmartSplitterService.calculate(input)
                         │        │
                         │        └─ floor allocations + remainder to primary
                         └─ prisma.$transaction(tx =>
                                  create Transaction
                                  create SplitAllocation[]
                                )
                                  │
                                  ▼
                              PostgreSQL 16
```

## File Changes

| File | Action | Description |
|---|---|---|
| `package.json` | Create | Scripts mínimos `dev`, `build`, `test`, `prisma:*`. |
| `tsconfig.json` | Create | Config TypeScript para `src/` y `tests/`. |
| `src/app.ts` | Create | Factory de Express con middlewares y router raíz. |
| `src/index.ts` | Create | Bootstrap HTTP y conexión Prisma. |
| `src/routes/transactions.routes.ts` | Create | Endpoint inicial `POST /transactions/split`. |
| `src/controllers/transactions.controller.ts` | Create | Traduce request/response; delega al service. |
| `src/services/smart-splitter.service.ts` | Create | Contrato puro del algoritmo floor + remainder. |
| `src/services/transactions.service.ts` | Create | Orquesta validación de dominio y `$transaction`. |
| `src/types/smart-splitter.ts` | Create | Tipos de entrada/salida del splitter. |
| `prisma/schema.prisma` | Create | `User`, `Account`, `Category`, `Transaction`, `SplitAllocation`. |
| `docker-compose.yml` | Create | PostgreSQL 16 para desarrollo local. |
| `tests/unit/services/smart-splitter.service.spec.ts` | Create | Suite TDD unitaria del splitter. |

## Interfaces / Contracts

```ts
export interface SplitTargetInput {
  accountId: string;
  categoryId?: string;
  percentage: number;
  isPrimary: boolean;
}

export interface SmartSplitRequest {
  userId: string;
  totalCents: number;
  targets: SplitTargetInput[];
}

export interface SplitAllocationResult {
  accountId: string;
  categoryId?: string;
  percentage: number;
  amountCents: number;
  isRemainderReceiver: boolean;
}

export interface SmartSplitter {
  calculate(input: SmartSplitRequest): SplitAllocationResult[];
}
```

Contrato de persistencia: `Account`, `Category` y `Transaction` requieren `userId`; `Transaction.amountCents` debe igualar la suma de `SplitAllocation.amountCents`; si `percentage` no suma 100, se rechaza; si hay remanente y no existe exactamente un primary, se rechaza.

## Testing Strategy

| Layer | What to Test | Approach |
|---|---|---|
| Unit | sumatoria exacta, remainder a primary, suma inválida, cents no enteros | Vitest sobre `SmartSplitterService` sin DB ni HTTP. |
| Integration | request válida crea transaction + splits atómicamente | Futuro test con Express + Prisma contra PostgreSQL de docker. |

## Migration / Rollout

No migration requerida fuera del bootstrap inicial. La primera migración Prisma creará el esquema base y dejará el sistema listo para desarrollo.

## Open Questions

- [ ] Confirmar si `amountCents` queda en `Int` o sube a `BigInt` en Prisma; no bloquea el diseño, pero sí la implementación del schema.
