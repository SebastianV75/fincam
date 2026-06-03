# Fincam Backend Bootstrap

Initial backend bootstrap for Fincam using Node.js, TypeScript, Express, Prisma, and PostgreSQL.

## Stack

- Node.js 20+
- TypeScript
- Express
- Prisma
- PostgreSQL 16 via Docker Compose
- Vitest

## Getting Started

1. Install dependencies:

```bash
npm install
```

2. Configure environment variables:

```bash
cp .env.example .env
```

`DATABASE_URL` is required by both Prisma and the API runtime. The default `.env.example` value expects the local Docker Compose PostgreSQL instance.

3. Start PostgreSQL:

```bash
docker compose up -d
```

4. Generate Prisma client:

```bash
npm run prisma:generate
```

5. Validate Prisma configuration:

```bash
npm run prisma:validate
```

6. Create the schema in the local database:

```bash
npx prisma db push
```

7. Start the API:

```bash
npm run dev
```

If `DATABASE_URL` is missing, the API exits immediately with a clear bootstrap error.

## Scripts

- `npm run dev`
- `npm run build`
- `npm run typecheck`
- `npm run test`
- `npm run prisma:generate`
- `npm run prisma:migrate`
- `npm run prisma:validate`

## API

- `GET /` returns service metadata
- `GET /health` returns readiness status
- `POST /transactions/split` calculates and persists a split transaction atomically

## Smart Splitter Rules

- Monetary amounts are accepted only as integer cents.
- Each split amount is calculated with `floor(totalCents * percentage / 100)`.
- Percentages must sum to `100`.
- Any remainder is assigned to exactly one primary account.
- Persistence is designed around `Prisma.$transaction`.
