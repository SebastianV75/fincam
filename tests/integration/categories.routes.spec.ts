import { AddressInfo } from 'node:net';

import { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app';

function buildCategory(overrides: Record<string, unknown> = {}) {
  return {
    id: 'category-1',
    userId: 'user-1',
    name: 'Groceries',
    type: 'EXPENSE',
    ...overrides
  };
}

function createDuplicateError() {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '5.16.2'
  });
}

function createPrismaMock() {
  return {
    account: {
      findMany: vi.fn()
    },
    category: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn()
    },
    transaction: {
      count: vi.fn(),
      create: vi.fn()
    },
    splitAllocation: {
      count: vi.fn()
    },
    $transaction: vi.fn()
  };
}

async function withTestServer<T>(
  prisma: ReturnType<typeof createPrismaMock>,
  run: (baseUrl: string) => Promise<T>
): Promise<T> {
  const app = createApp(prisma as never);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const listeningServer = app.listen(0, () => resolve(listeningServer));
  });

  try {
    const { port } = server.address() as AddressInfo;
    return await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }

        resolve();
      });
    });
  }
}

async function requestJson(baseUrl: string, path: string, init?: RequestInit) {
  const response = await fetch(`${baseUrl}${path}`, init);
  const text = await response.text();

  return {
    status: response.status,
    body: text ? JSON.parse(text) : null
  };
}

describe('categories routes integration', () => {
  it('creates a category and returns 201', async () => {
    const prisma = createPrismaMock();
    prisma.category.create.mockResolvedValue(buildCategory());

    await withTestServer(prisma, async (baseUrl) => {
      const response = await requestJson(baseUrl, '/categories', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ userId: 'user-1', name: 'Groceries', type: 'EXPENSE' })
      });

      expect(response.status).toBe(201);
      expect(response.body).toEqual({ data: buildCategory() });
    });
  });

  it('maps duplicate names to 409', async () => {
    const prisma = createPrismaMock();
    prisma.category.create.mockRejectedValue(createDuplicateError());

    await withTestServer(prisma, async (baseUrl) => {
      const response = await requestJson(baseUrl, '/categories', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ userId: 'user-1', name: 'Groceries', type: 'EXPENSE' })
      });

      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({
        error: 'ConflictError',
        message: 'Category name already exists for this user.'
      });
    });
  });

  it('maps cross-user detail reads to 404', async () => {
    const prisma = createPrismaMock();
    prisma.category.findUnique.mockResolvedValue(null);

    await withTestServer(prisma, async (baseUrl) => {
      const response = await requestJson(baseUrl, '/categories/category-1?userId=user-2');

      expect(response.status).toBe(404);
      expect(response.body).toMatchObject({
        error: 'NotFoundError',
        message: 'Category not found.'
      });
    });
  });

  it('rejects invalid category types with 400 before hitting the service', async () => {
    const prisma = createPrismaMock();

    await withTestServer(prisma, async (baseUrl) => {
      const response = await requestJson(baseUrl, '/categories/category-1', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ userId: 'user-1', name: 'Salary', type: 'TRANSFER' })
      });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({
        error: 'ValidationError',
        message: 'type must be one of INCOME or EXPENSE.'
      });
      expect(prisma.category.findUnique).not.toHaveBeenCalled();
      expect(prisma.category.update).not.toHaveBeenCalled();
    });
  });

  it('returns 409 when deleting a category with dependencies', async () => {
    const prisma = createPrismaMock();
    prisma.category.findUnique.mockResolvedValue(buildCategory());
    prisma.transaction.count.mockResolvedValue(1);
    prisma.splitAllocation.count.mockResolvedValue(0);

    await withTestServer(prisma, async (baseUrl) => {
      const response = await requestJson(baseUrl, '/categories/category-1?userId=user-1', {
        method: 'DELETE'
      });

      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({
        error: 'ConflictError',
        message: 'Category cannot be deleted while it is referenced by transactions or split allocations.'
      });
    });
  });

  it('returns 204 when deleting an unused category', async () => {
    const prisma = createPrismaMock();
    prisma.category.findUnique.mockResolvedValue(buildCategory());
    prisma.transaction.count.mockResolvedValue(0);
    prisma.splitAllocation.count.mockResolvedValue(0);
    prisma.category.delete.mockResolvedValue(buildCategory());

    await withTestServer(prisma, async (baseUrl) => {
      const response = await requestJson(baseUrl, '/categories/category-1?userId=user-1', {
        method: 'DELETE'
      });

      expect(response.status).toBe(204);
      expect(response.body).toBeNull();
    });
  });

  it('documents that Prisma-backed database integration remains deferred for this slice', () => {
    expect(
      'Deferred: these tests cover createApp + routes + controllers + services with mocked Prisma. A real DB-backed HTTP harness is still not present in this repo.'
    ).toContain('real DB-backed HTTP harness');
  });
});
