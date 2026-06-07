import { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';

import { ConflictError, NotFoundError } from '../../../src/errors/app-error';
import { AccountsService } from '../../../src/services/accounts.service';
import { CreateAccountInput, UpdateAccountInput } from '../../../src/types/accounts';

function buildCreateInput(overrides: Partial<CreateAccountInput> = {}): CreateAccountInput {
  return {
    userId: 'user-1',
    name: 'Wallet',
    type: 'CASH',
    isPrimary: false,
    ...overrides
  };
}

function buildUpdateInput(overrides: Partial<UpdateAccountInput> = {}): UpdateAccountInput {
  return {
    id: 'account-1',
    userId: 'user-1',
    name: 'Updated Wallet',
    type: 'CHECKING',
    isPrimary: false,
    ...overrides
  };
}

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

function createDuplicateError() {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '5.16.2'
  });
}

function createForeignKeyError() {
  return new Prisma.PrismaClientKnownRequestError('Foreign key constraint failed', {
    code: 'P2003',
    clientVersion: '5.16.2'
  });
}

function createService() {
  const tx = {
    account: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      delete: vi.fn()
    },
    transaction: {
      count: vi.fn()
    },
    splitAllocation: {
      count: vi.fn()
    },
    $executeRaw: vi.fn()
  };

  const prismaClient = {
    account: tx.account,
    transaction: tx.transaction,
    splitAllocation: tx.splitAllocation,
    $transaction: vi.fn(async (callback: (client: typeof tx) => unknown) => callback(tx))
  };

  const service = new AccountsService(prismaClient as never);

  return { service, prismaClient, tx };
}

describe('AccountsService', () => {
  it('creates an account inside the user scope', async () => {
    const { service, prismaClient } = createService();

    prismaClient.account.create.mockResolvedValue(buildAccount());

    await expect(service.createAccount(buildCreateInput())).resolves.toEqual(buildAccount());
    expect(prismaClient.account.create).toHaveBeenCalledWith({
      data: {
        userId: 'user-1',
        name: 'Wallet',
        type: 'CASH',
        isPrimary: false
      }
    });
  });

  it('lists only accounts owned by the user', async () => {
    const { service, prismaClient } = createService();

    prismaClient.account.findMany.mockResolvedValue([buildAccount(), buildAccount({ id: 'account-2', name: 'Savings' })]);

    await expect(service.listAccounts({ userId: 'user-1' })).resolves.toEqual([
      buildAccount(),
      buildAccount({ id: 'account-2', name: 'Savings' })
    ]);
    expect(prismaClient.account.findMany).toHaveBeenCalledWith({
      where: { userId: 'user-1' },
      orderBy: [{ isPrimary: 'desc' }, { name: 'asc' }]
    });
  });

  it('returns account detail only when owned by the user', async () => {
    const { service, prismaClient } = createService();

    prismaClient.account.findUnique.mockResolvedValue(buildAccount());

    await expect(service.getAccount({ id: 'account-1', userId: 'user-1' })).resolves.toEqual(buildAccount());
    expect(prismaClient.account.findUnique).toHaveBeenCalledWith({
      where: {
        id_userId: {
          id: 'account-1',
          userId: 'user-1'
        }
      }
    });
  });

  it('rejects cross-user reads with not found', async () => {
    const { service, prismaClient } = createService();

    prismaClient.account.findUnique.mockResolvedValue(null);

    await expect(service.getAccount({ id: 'account-1', userId: 'user-2' })).rejects.toBeInstanceOf(NotFoundError);
  });

  it('rejects duplicate account names for the same user on create', async () => {
    const { service, prismaClient } = createService();

    prismaClient.account.create.mockRejectedValue(createDuplicateError());

    await expect(service.createAccount(buildCreateInput())).rejects.toMatchObject({
      name: 'ConflictError',
      message: 'Account name already exists for this user.'
    });
  });

  it('updates an owned account within the user scope', async () => {
    const { service, prismaClient } = createService();

    prismaClient.account.findUnique.mockResolvedValueOnce(buildAccount());
    prismaClient.account.update.mockResolvedValue(buildAccount({ name: 'Updated Wallet', type: 'CHECKING' }));

    await expect(service.updateAccount(buildUpdateInput())).resolves.toEqual(
      buildAccount({ name: 'Updated Wallet', type: 'CHECKING' })
    );
    expect(prismaClient.account.update).toHaveBeenCalledWith({
      where: {
        id_userId: {
          id: 'account-1',
          userId: 'user-1'
        }
      },
      data: {
        name: 'Updated Wallet',
        type: 'CHECKING',
        isPrimary: false
      }
    });
  });

  it('preserves the current primary flag when update omits isPrimary', async () => {
    const { service, prismaClient } = createService();

    prismaClient.account.findUnique.mockResolvedValue(buildAccount({ isPrimary: true }));
    prismaClient.account.update.mockResolvedValue(buildAccount({ name: 'Updated Wallet', type: 'CHECKING', isPrimary: true }));

    await expect(service.updateAccount(buildUpdateInput({ isPrimary: undefined }))).resolves.toEqual(
      buildAccount({ name: 'Updated Wallet', type: 'CHECKING', isPrimary: true })
    );
    expect(prismaClient.$transaction).not.toHaveBeenCalled();
    expect(prismaClient.account.update).toHaveBeenCalledWith({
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

  it('rejects cross-user updates with not found', async () => {
    const { service, prismaClient } = createService();

    prismaClient.account.findUnique.mockResolvedValue(null);

    await expect(service.updateAccount(buildUpdateInput())).rejects.toBeInstanceOf(NotFoundError);
    expect(prismaClient.account.update).not.toHaveBeenCalled();
  });

  it('rejects duplicate account names for the same user on update', async () => {
    const { service, prismaClient } = createService();

    prismaClient.account.findUnique.mockResolvedValue(buildAccount());
    prismaClient.account.update.mockRejectedValue(createDuplicateError());

    await expect(service.updateAccount(buildUpdateInput({ name: 'Wallet 2' }))).rejects.toMatchObject({
      name: 'ConflictError',
      message: 'Account name already exists for this user.'
    });
  });

  it('atomically switches the primary account on create', async () => {
    const { service, prismaClient, tx } = createService();

    tx.account.updateMany.mockResolvedValue({ count: 1 });
    tx.account.create.mockResolvedValue(buildAccount({ id: 'account-2', name: 'Checking', type: 'CHECKING', isPrimary: true }));

    await expect(service.createAccount(buildCreateInput({ name: 'Checking', type: 'CHECKING', isPrimary: true }))).resolves.toEqual(
      buildAccount({ id: 'account-2', name: 'Checking', type: 'CHECKING', isPrimary: true })
    );

    expect(prismaClient.$transaction).toHaveBeenCalledOnce();
    expect(tx.$executeRaw).toHaveBeenCalledOnce();
    expect(tx.account.updateMany).toHaveBeenCalledWith({
      where: {
        userId: 'user-1',
        isPrimary: true
      },
      data: {
        isPrimary: false
      }
    });
    expect(tx.account.create).toHaveBeenCalledWith({
      data: {
        userId: 'user-1',
        name: 'Checking',
        type: 'CHECKING',
        isPrimary: true
      }
    });
  });

  it('atomically switches the primary account on update', async () => {
    const { service, prismaClient, tx } = createService();

    tx.account.findUnique.mockResolvedValue(buildAccount());
    tx.account.updateMany.mockResolvedValue({ count: 1 });
    tx.account.update.mockResolvedValue(buildAccount({ name: 'Wallet', isPrimary: true }));

    await expect(service.updateAccount(buildUpdateInput({ name: 'Wallet', type: 'CASH', isPrimary: true }))).resolves.toEqual(
      buildAccount({ name: 'Wallet', isPrimary: true })
    );

    expect(prismaClient.$transaction).toHaveBeenCalledOnce();
    expect(tx.$executeRaw).toHaveBeenCalledOnce();
    expect(tx.account.findUnique).toHaveBeenCalledWith({
      where: {
        id_userId: {
          id: 'account-1',
          userId: 'user-1'
        }
      }
    });
    expect(tx.account.updateMany).toHaveBeenCalledWith({
      where: {
        userId: 'user-1',
        isPrimary: true,
        NOT: {
          id: 'account-1'
        }
      },
      data: {
        isPrimary: false
      }
    });
  });

  it('deletes an unused owned account', async () => {
    const { service, prismaClient } = createService();

    prismaClient.account.findUnique.mockResolvedValue(buildAccount());
    prismaClient.transaction.count.mockResolvedValue(0);
    prismaClient.splitAllocation.count.mockResolvedValue(0);
    prismaClient.account.delete.mockResolvedValue(buildAccount());

    await expect(service.deleteAccount({ id: 'account-1', userId: 'user-1' })).resolves.toBeUndefined();
    expect(prismaClient.account.delete).toHaveBeenCalledWith({
      where: {
        id_userId: {
          id: 'account-1',
          userId: 'user-1'
        }
      }
    });
  });

  it('rejects deleting accounts with transaction dependencies', async () => {
    const { service, prismaClient } = createService();

    prismaClient.account.findUnique.mockResolvedValue(buildAccount());
    prismaClient.transaction.count.mockResolvedValue(1);
    prismaClient.splitAllocation.count.mockResolvedValue(0);

    await expect(service.deleteAccount({ id: 'account-1', userId: 'user-1' })).rejects.toMatchObject({
      name: 'ConflictError',
      message: 'Account cannot be deleted while it is referenced by transactions or split allocations.'
    });
    expect(prismaClient.account.delete).not.toHaveBeenCalled();
  });

  it('rejects deleting accounts with split allocation dependencies', async () => {
    const { service, prismaClient } = createService();

    prismaClient.account.findUnique.mockResolvedValue(buildAccount());
    prismaClient.transaction.count.mockResolvedValue(0);
    prismaClient.splitAllocation.count.mockResolvedValue(1);

    await expect(service.deleteAccount({ id: 'account-1', userId: 'user-1' })).rejects.toBeInstanceOf(ConflictError);
    expect(prismaClient.account.delete).not.toHaveBeenCalled();
  });

  it('maps foreign key delete races to conflict', async () => {
    const { service, prismaClient } = createService();

    prismaClient.account.findUnique.mockResolvedValue(buildAccount());
    prismaClient.transaction.count.mockResolvedValue(0);
    prismaClient.splitAllocation.count.mockResolvedValue(0);
    prismaClient.account.delete.mockRejectedValue(createForeignKeyError());

    await expect(service.deleteAccount({ id: 'account-1', userId: 'user-1' })).rejects.toMatchObject({
      name: 'ConflictError',
      message: 'Account cannot be deleted while it is referenced by transactions or split allocations.'
    });
  });

  it('rejects cross-user deletes with not found', async () => {
    const { service, prismaClient } = createService();

    prismaClient.account.findUnique.mockResolvedValue(null);

    await expect(service.deleteAccount({ id: 'account-1', userId: 'user-2' })).rejects.toBeInstanceOf(NotFoundError);
    expect(prismaClient.account.delete).not.toHaveBeenCalled();
  });
});
