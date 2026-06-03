import { describe, expect, it, vi } from 'vitest';

import { TransactionsService } from '../../../src/services/transactions.service';
import { CreateSplitTransactionRequest, SplitAllocationResult } from '../../../src/types/smart-splitter';

function buildInput(overrides: Partial<CreateSplitTransactionRequest> = {}): CreateSplitTransactionRequest {
  return {
    userId: 'user-1',
    totalCents: 1000,
    description: 'Split purchase',
    type: 'EXPENSE',
    occurredAt: '2026-01-10T12:00:00.000Z',
    targets: [
      { accountId: 'account-1', categoryId: 'category-1', percentage: 60, isPrimary: true },
      { accountId: 'account-2', categoryId: 'category-2', percentage: 40, isPrimary: false }
    ],
    ...overrides
  };
}

function buildAllocations(): SplitAllocationResult[] {
  return [
    { accountId: 'account-1', categoryId: 'category-1', percentage: 60, amountCents: 600, isRemainderReceiver: false },
    { accountId: 'account-2', categoryId: 'category-2', percentage: 40, amountCents: 400, isRemainderReceiver: false }
  ];
}

function createService() {
  const splitter = {
    calculate: vi.fn(() => buildAllocations())
  };

  const tx = {
    account: {
      findMany: vi.fn()
    },
    category: {
      findMany: vi.fn()
    },
    transaction: {
      create: vi.fn()
    }
  };

  const prismaClient = {
    $transaction: vi.fn(async (callback: (client: typeof tx) => unknown) => callback(tx))
  };

  const service = new TransactionsService(prismaClient as never, splitter as never);

  return { service, splitter, tx, prismaClient };
}

describe('TransactionsService', () => {
  it('rejects unsupported transaction types with a clear validation error', async () => {
    const { service } = createService();

    await expect(service.createSplitTransaction(buildInput({ type: 'REFUND' as never }))).rejects.toMatchObject({
      name: 'ValidationError',
      message: 'type must be one of INCOME, EXPENSE, or TRANSFER.'
    });
  });

  it('rejects invalid occurredAt values with a clear validation error', async () => {
    const { service } = createService();

    await expect(service.createSplitTransaction(buildInput({ occurredAt: 'not-a-date' }))).rejects.toMatchObject({
      name: 'ValidationError',
      message: 'occurredAt must be a valid ISO-8601 date string.'
    });
  });

  it('rejects account ids that are not owned by the input user', async () => {
    const { service, tx } = createService();

    tx.account.findMany.mockResolvedValue([{ id: 'account-1' }]);
    tx.category.findMany.mockResolvedValue([{ id: 'category-1' }, { id: 'category-2' }]);

    await expect(service.createSplitTransaction(buildInput())).rejects.toMatchObject({
      name: 'ValidationError',
      message: 'accountId must reference an account owned by userId.',
      details: {
        accountId: 'account-2',
        userId: 'user-1'
      }
    });

    expect(tx.transaction.create).not.toHaveBeenCalled();
  });

  it('rejects category ids that are not owned by the input user', async () => {
    const { service, tx } = createService();

    tx.account.findMany.mockResolvedValue([{ id: 'account-1' }, { id: 'account-2' }]);
    tx.category.findMany.mockResolvedValue([{ id: 'category-1' }]);

    await expect(service.createSplitTransaction(buildInput())).rejects.toMatchObject({
      name: 'ValidationError',
      message: 'categoryId must reference a category owned by userId.',
      details: {
        categoryId: 'category-2',
        userId: 'user-1'
      }
    });

    expect(tx.transaction.create).not.toHaveBeenCalled();
  });

  it('persists the split transaction after ownership validation passes', async () => {
    const { service, tx } = createService();

    tx.account.findMany.mockResolvedValue([{ id: 'account-1' }, { id: 'account-2' }]);
    tx.category.findMany.mockResolvedValue([{ id: 'category-1' }, { id: 'category-2' }]);
    tx.transaction.create.mockResolvedValue({
      id: 'transaction-1',
      userId: 'user-1',
      amountCents: 1000,
      splits: [
        { accountId: 'account-1', categoryId: 'category-1', percentage: 60, amountCents: 600, isRemainderReceiver: false },
        { accountId: 'account-2', categoryId: 'category-2', percentage: 40, amountCents: 400, isRemainderReceiver: false }
      ]
    });

    const result = await service.createSplitTransaction(buildInput());

    expect(tx.transaction.create).toHaveBeenCalledOnce();
    expect(result).toEqual({
      transactionId: 'transaction-1',
      userId: 'user-1',
      totalCents: 1000,
      allocations: buildAllocations()
    });
  });
});
