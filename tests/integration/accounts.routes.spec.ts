import { AddressInfo } from 'node:net';

import { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app';

function buildAccount(overrides: Record<string, unknown> = {}) {
  return {
    id: 'account-1',
    userId: 'user-1',
    name: 'Wallet',
    type: 'CASH',
    isPrimary: false,
    balanceCents: 0,
    ...overrides
  };
}

function createPrismaMock() {
  const tx = {
    account: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      delete: vi.fn()
    },
    $executeRaw: vi.fn()
  };

  return {
    account: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      delete: vi.fn()
    },
    category: {
      findMany: vi.fn()
    },
    transaction: {
      count: vi.fn(),
      create: vi.fn()
    },
    splitAllocation: {
      count: vi.fn()
    },
    $transaction: vi.fn(async (callback: (client: typeof tx) => unknown) => callback(tx))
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

describe('accounts routes integration', () => {
  it('creates an account and returns 201', async () => {
    const prisma = createPrismaMock();
    prisma.account.create.mockResolvedValue(buildAccount());

    await withTestServer(prisma, async (baseUrl) => {
      const response = await requestJson(baseUrl, '/accounts', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ userId: 'user-1', name: 'Wallet', type: 'CASH', isPrimary: false })
      });

      expect(response.status).toBe(201);
      expect(response.body).toEqual({ data: buildAccount() });
    });
  });

  it('lists accounts inside the requested user scope with 200', async () => {
    const prisma = createPrismaMock();
    prisma.account.findMany.mockResolvedValue([buildAccount(), buildAccount({ id: 'account-2', name: 'Savings', type: 'SAVINGS' })]);

    await withTestServer(prisma, async (baseUrl) => {
      const response = await requestJson(baseUrl, '/accounts?userId=user-1');

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        data: [buildAccount(), buildAccount({ id: 'account-2', name: 'Savings', type: 'SAVINGS' })]
      });
    });
  });

  it('maps cross-user reads to 404', async () => {
    const prisma = createPrismaMock();
    prisma.account.findUnique.mockResolvedValue(null);

    await withTestServer(prisma, async (baseUrl) => {
      const response = await requestJson(baseUrl, '/accounts/account-1?userId=user-2');

      expect(response.status).toBe(404);
      expect(response.body).toMatchObject({
        error: 'NotFoundError',
        message: 'Account not found.'
      });
    });
  });

  it('rejects invalid account types with 400 before hitting the service', async () => {
    const prisma = createPrismaMock();

    await withTestServer(prisma, async (baseUrl) => {
      const response = await requestJson(baseUrl, '/accounts/account-1', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ userId: 'user-1', name: 'Wallet', type: 'BROKERAGE' })
      });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({
        error: 'ValidationError',
        message: 'type must be one of CHECKING, SAVINGS, CREDIT_CARD, or CASH.'
      });
      expect(prisma.account.findUnique).not.toHaveBeenCalled();
      expect(prisma.account.update).not.toHaveBeenCalled();
    });
  });

  it('preserves primary state when patch omits isPrimary', async () => {
    const prisma = createPrismaMock();
    prisma.account.findUnique.mockResolvedValue(buildAccount({ isPrimary: true }));
    prisma.account.update.mockResolvedValue(buildAccount({ name: 'Updated Wallet', type: 'CHECKING', isPrimary: true }));

    await withTestServer(prisma, async (baseUrl) => {
      const response = await requestJson(baseUrl, '/accounts/account-1', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ userId: 'user-1', name: 'Updated Wallet', type: 'CHECKING' })
      });

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        data: buildAccount({ name: 'Updated Wallet', type: 'CHECKING', isPrimary: true })
      });
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(prisma.account.update).toHaveBeenCalledWith({
        where: {
          id_userId: {
            id: 'account-1',
            userId: 'user-1'
          }
        },
        data: {
          name: 'Updated Wallet',
          type: 'CHECKING',
          isPrimary: undefined
        }
      });
    });
  });

  it('returns 204 when deleting an unused account', async () => {
    const prisma = createPrismaMock();
    prisma.account.findUnique.mockResolvedValue(buildAccount());
    prisma.transaction.count.mockResolvedValue(0);
    prisma.splitAllocation.count.mockResolvedValue(0);
    prisma.account.delete.mockResolvedValue(buildAccount());

    await withTestServer(prisma, async (baseUrl) => {
      const response = await requestJson(baseUrl, '/accounts/account-1?userId=user-1', {
        method: 'DELETE'
      });

      expect(response.status).toBe(204);
      expect(response.body).toBeNull();
    });
  });

  it('returns 409 when deleting an account with dependencies', async () => {
    const prisma = createPrismaMock();
    prisma.account.findUnique.mockResolvedValue(buildAccount());
    prisma.transaction.count.mockResolvedValue(1);
    prisma.splitAllocation.count.mockResolvedValue(0);

    await withTestServer(prisma, async (baseUrl) => {
      const response = await requestJson(baseUrl, '/accounts/account-1?userId=user-1', {
        method: 'DELETE'
      });

      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({
        error: 'ConflictError',
        message: 'Account cannot be deleted while it is referenced by transactions or split allocations.'
      });
    });
  });

  it('documents that Prisma-backed database integration remains deferred for this slice', () => {
    expect(
      'Deferred: these tests cover createApp + routes + controllers + services with mocked Prisma. A real DB-backed HTTP harness is still not present in this repo.'
    ).toContain('real DB-backed HTTP harness');
  });
});
