# Proposal: Smart Splitter Bootstrap

El proyecto fincam inicia como una API REST (Node.js/TypeScript) para finanzas personales. Este cambio establece la base arquitectónica e implementa el dominio core: un "Smart Splitter" de transacciones que garantiza aritmética exacta con centavos.

## Quick path
1. Inicializar la estructura del proyecto (Node.js/TypeScript).
2. Configurar la base de datos (PostgreSQL 16) y Prisma ORM.
3. Implementar y testear exhaustivamente el algoritmo de Smart Splitter de forma aislada.

## Intent
Crear la base del proyecto y el núcleo de la lógica financiera garantizando exactitud matemática. El Smart Splitter debe distribuir montos usando división entera (floor), asignando el remanente a la cuenta principal del usuario, evitando pérdida de centavos.

## Scope

### In Scope
- Estructura Node.js, Express, TypeScript, Vitest.
- `docker-compose.yml` (PostgreSQL 16).
- `prisma/schema.prisma` (User, Account, Category, Transaction, SplitAllocation).
- Implementación de `smartSplitter` (función pura).
- Tests unitarios (TDD) del Smart Splitter (suma exacta, remanente a primaria, % inválidos).
- Diseño para usar `Prisma.$transaction` en la capa de persistencia.

### Out of Scope
- Endpoints completos de la API.
- Autenticación real (se asumirá mock o `userId` inyectado).
- UI/Frontend.
- Contabilidad de doble entrada (Full double-entry ledger).

## Capabilities

### New Capabilities
- `smart-splitter`: Algoritmo de división entera de dinero con asignación de remanente.
- `fincam-core`: Modelos de datos para transacciones, cuentas y categorías (Single-Entry con splits).

### Modified Capabilities
- None

## Approach
**Arquitectura**: Single-Entry Transaction con tabla `SplitAllocation`.
**Dominio**: Operamos **solo enteros** (centavos). Nada de `float` o `Decimal`. Aislamiento estricto por `userId`.
**Algoritmo**: `split_cents = floor(total_cents * percentage / 100)`. El remanente (`total - sum(splits)`) va a la cuenta con `isPrimary=true`. Toda escritura en base de datos será con `Prisma.$transaction`.

## Affected Areas

| Area | Impact | Description |
|------|--------|-------------|
| `src/services/` | New | Lógica pura del `smart-splitter`. |
| `tests/unit/` | New | Suite TDD para Smart Splitter. |
| `prisma/` | New | `schema.prisma` con modelos base. |
| `/` | New | Infraestructura (`docker-compose.yml`, configs). |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Remanente sin cuenta primaria | High | Validar que exista una cuenta principal antes de dividir, o arrojar error. |
| Porcentajes != 100% | Medium | Arrojar ValidationError si la suma no es exactamente 100. |

## Rollback Plan
Al ser el bootstrap del proyecto, el rollback consiste en borrar los directorios generados (`src`, `prisma`, `tests`) y el `docker-compose.yml`, o hacer hard reset al commit inicial.

## Dependencies
- Ninguna externa previa.
- Requiere Docker para PostgreSQL.

## Success Criteria
- [ ] Schema de Prisma creado con `Account(isPrimary)` y `SplitAllocation`.
- [ ] Postgres levanta vía `docker-compose`.
- [ ] Función Smart Splitter pasa los tests de división exacta, remanente, y % inválidos.