import { PrismaClient } from '@prisma/client';

function getDatabaseUrl(): string {
  const databaseUrl = process.env.DATABASE_URL?.trim();

  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required. Copy .env.example to .env and set a PostgreSQL connection string.');
  }

  return databaseUrl;
}

declare global {
  // eslint-disable-next-line no-var
  var __fincamPrisma__: PrismaClient | undefined;
}

getDatabaseUrl();

export const prisma = globalThis.__fincamPrisma__ ?? new PrismaClient();

if (process.env.NODE_ENV !== 'production') {
  globalThis.__fincamPrisma__ = prisma;
}
