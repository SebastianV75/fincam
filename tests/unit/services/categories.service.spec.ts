import { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';

import { ConflictError, NotFoundError, ValidationError } from '../../../src/errors/app-error';
import { CategoriesService } from '../../../src/services/categories.service';
import { CreateCategoryInput, UpdateCategoryInput } from '../../../src/types/categories';

function buildCreateInput(overrides: Partial<CreateCategoryInput> = {}): CreateCategoryInput {
  return {
    userId: 'user-1',
    name: 'Salary',
    type: 'INCOME',
    ...overrides
  };
}

function buildUpdateInput(overrides: Partial<UpdateCategoryInput> = {}): UpdateCategoryInput {
  return {
    id: 'category-1',
    userId: 'user-1',
    name: 'Groceries',
    type: 'EXPENSE',
    ...overrides
  };
}

function buildCategory(overrides: Record<string, unknown> = {}) {
  return {
    id: 'category-1',
    userId: 'user-1',
    name: 'Salary',
    type: 'INCOME',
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
  const prismaClient = {
    category: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn()
    },
    transaction: {
      count: vi.fn()
    },
    splitAllocation: {
      count: vi.fn()
    }
  };

  const service = new CategoriesService(prismaClient as never);

  return { service, prismaClient };
}

describe('CategoriesService', () => {
  it('creates a category inside the user scope', async () => {
    const { service, prismaClient } = createService();

    prismaClient.category.create.mockResolvedValue(buildCategory());

    await expect(service.createCategory(buildCreateInput())).resolves.toEqual(buildCategory());
    expect(prismaClient.category.create).toHaveBeenCalledWith({
      data: {
        userId: 'user-1',
        name: 'Salary',
        type: 'INCOME'
      }
    });
  });

  it('lists only categories owned by the user', async () => {
    const { service, prismaClient } = createService();

    prismaClient.category.findMany.mockResolvedValue([buildCategory({ name: 'Groceries', type: 'EXPENSE' }), buildCategory()]);

    await expect(service.listCategories({ userId: 'user-1' })).resolves.toEqual([
      buildCategory({ name: 'Groceries', type: 'EXPENSE' }),
      buildCategory()
    ]);
    expect(prismaClient.category.findMany).toHaveBeenCalledWith({
      where: { userId: 'user-1' },
      orderBy: { name: 'asc' }
    });
  });

  it('returns category detail only when owned by the user', async () => {
    const { service, prismaClient } = createService();

    prismaClient.category.findUnique.mockResolvedValue(buildCategory());

    await expect(service.getCategory({ id: 'category-1', userId: 'user-1' })).resolves.toEqual(buildCategory());
    expect(prismaClient.category.findUnique).toHaveBeenCalledWith({
      where: {
        id_userId: {
          id: 'category-1',
          userId: 'user-1'
        }
      }
    });
  });

  it('rejects cross-user reads with not found', async () => {
    const { service, prismaClient } = createService();

    prismaClient.category.findUnique.mockResolvedValue(null);

    await expect(service.getCategory({ id: 'category-1', userId: 'user-2' })).rejects.toBeInstanceOf(NotFoundError);
  });

  it('rejects duplicate category names for the same user on create', async () => {
    const { service, prismaClient } = createService();

    prismaClient.category.create.mockRejectedValue(createDuplicateError());

    await expect(service.createCategory(buildCreateInput())).rejects.toMatchObject({
      name: 'ConflictError',
      message: 'Category name already exists for this user.'
    });
  });

  it('rejects invalid category types on create', async () => {
    const { service, prismaClient } = createService();

    await expect(service.createCategory(buildCreateInput({ type: 'TRANSFER' as never }))).rejects.toMatchObject({
      name: 'ValidationError',
      message: 'type must be one of INCOME or EXPENSE.'
    });
    expect(prismaClient.category.create).not.toHaveBeenCalled();
  });

  it('updates an owned category within the user scope', async () => {
    const { service, prismaClient } = createService();

    prismaClient.category.findUnique.mockResolvedValueOnce(buildCategory());
    prismaClient.category.update.mockResolvedValue(buildCategory({ name: 'Groceries', type: 'EXPENSE' }));

    await expect(service.updateCategory(buildUpdateInput())).resolves.toEqual(buildCategory({ name: 'Groceries', type: 'EXPENSE' }));
    expect(prismaClient.category.update).toHaveBeenCalledWith({
      where: {
        id_userId: {
          id: 'category-1',
          userId: 'user-1'
        }
      },
      data: {
        name: 'Groceries',
        type: 'EXPENSE'
      }
    });
  });

  it('rejects cross-user updates with not found', async () => {
    const { service, prismaClient } = createService();

    prismaClient.category.findUnique.mockResolvedValue(null);

    await expect(service.updateCategory(buildUpdateInput())).rejects.toBeInstanceOf(NotFoundError);
    expect(prismaClient.category.update).not.toHaveBeenCalled();
  });

  it('rejects duplicate category names for the same user on update', async () => {
    const { service, prismaClient } = createService();

    prismaClient.category.findUnique.mockResolvedValue(buildCategory());
    prismaClient.category.update.mockRejectedValue(createDuplicateError());

    await expect(service.updateCategory(buildUpdateInput({ name: 'Rent' }))).rejects.toMatchObject({
      name: 'ConflictError',
      message: 'Category name already exists for this user.'
    });
  });

  it('rejects invalid category types on update', async () => {
    const { service, prismaClient } = createService();

    await expect(service.updateCategory(buildUpdateInput({ type: 'TRANSFER' as never }))).rejects.toBeInstanceOf(ValidationError);
    expect(prismaClient.category.findUnique).not.toHaveBeenCalled();
    expect(prismaClient.category.update).not.toHaveBeenCalled();
  });

  it('deletes an unused owned category', async () => {
    const { service, prismaClient } = createService();

    prismaClient.category.findUnique.mockResolvedValue(buildCategory());
    prismaClient.transaction.count.mockResolvedValue(0);
    prismaClient.splitAllocation.count.mockResolvedValue(0);
    prismaClient.category.delete.mockResolvedValue(buildCategory());

    await expect(service.deleteCategory({ id: 'category-1', userId: 'user-1' })).resolves.toBeUndefined();
    expect(prismaClient.category.delete).toHaveBeenCalledWith({
      where: {
        id_userId: {
          id: 'category-1',
          userId: 'user-1'
        }
      }
    });
  });

  it('rejects cross-user deletes with not found', async () => {
    const { service, prismaClient } = createService();

    prismaClient.category.findUnique.mockResolvedValue(null);

    await expect(service.deleteCategory({ id: 'category-1', userId: 'user-2' })).rejects.toBeInstanceOf(NotFoundError);
    expect(prismaClient.category.delete).not.toHaveBeenCalled();
  });

  it('rejects deleting categories with transaction dependencies', async () => {
    const { service, prismaClient } = createService();

    prismaClient.category.findUnique.mockResolvedValue(buildCategory());
    prismaClient.transaction.count.mockResolvedValue(1);
    prismaClient.splitAllocation.count.mockResolvedValue(0);

    await expect(service.deleteCategory({ id: 'category-1', userId: 'user-1' })).rejects.toMatchObject({
      name: 'ConflictError',
      message: 'Category cannot be deleted while it is referenced by transactions or split allocations.'
    });
    expect(prismaClient.category.delete).not.toHaveBeenCalled();
  });

  it('rejects deleting categories with split allocation dependencies', async () => {
    const { service, prismaClient } = createService();

    prismaClient.category.findUnique.mockResolvedValue(buildCategory());
    prismaClient.transaction.count.mockResolvedValue(0);
    prismaClient.splitAllocation.count.mockResolvedValue(1);

    await expect(service.deleteCategory({ id: 'category-1', userId: 'user-1' })).rejects.toBeInstanceOf(ConflictError);
    expect(prismaClient.category.delete).not.toHaveBeenCalled();
  });

  it('maps foreign key delete races to conflict', async () => {
    const { service, prismaClient } = createService();

    prismaClient.category.findUnique.mockResolvedValue(buildCategory());
    prismaClient.transaction.count.mockResolvedValue(0);
    prismaClient.splitAllocation.count.mockResolvedValue(0);
    prismaClient.category.delete.mockRejectedValue(createForeignKeyError());

    await expect(service.deleteCategory({ id: 'category-1', userId: 'user-1' })).rejects.toMatchObject({
      name: 'ConflictError',
      message: 'Category cannot be deleted while it is referenced by transactions or split allocations.'
    });
  });
});
