import { CategoryType, Prisma, PrismaClient } from '@prisma/client';

import { ConflictError, NotFoundError, ValidationError } from '../errors/app-error';
import { CategoryDto, CategoryLookup, CategoryScope, CreateCategoryInput, UpdateCategoryInput } from '../types/categories';

function assertNonEmpty(value: string, fieldName: string): void {
  if (!value.trim()) {
    throw new ValidationError(`${fieldName} is required.`);
  }
}

function assertValidCategoryType(type: CategoryType): void {
  if (!Object.values(CategoryType).includes(type)) {
    throw new ValidationError('type must be one of INCOME or EXPENSE.');
  }
}

function normalizeCategoryPayload<T extends CreateCategoryInput | UpdateCategoryInput>(input: T) {
  assertNonEmpty(input.userId, 'userId');
  assertNonEmpty(input.name, 'name');
  assertValidCategoryType(input.type);

  return {
    name: input.name.trim(),
    type: input.type
  };
}

function isDuplicateNameError(error: unknown): error is Prisma.PrismaClientKnownRequestError {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

function isForeignKeyConstraintError(error: unknown): error is Prisma.PrismaClientKnownRequestError {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003';
}

function mapDuplicateNameError(error: unknown): never {
  if (isDuplicateNameError(error)) {
    throw new ConflictError('Category name already exists for this user.');
  }

  throw error;
}

function mapDeleteConflictError(error: unknown): never {
  if (isForeignKeyConstraintError(error)) {
    throw new ConflictError('Category cannot be deleted while it is referenced by transactions or split allocations.');
  }

  throw error;
}

export class CategoriesService {
  constructor(private readonly prismaClient: PrismaClient) {}

  async listCategories(scope: CategoryScope): Promise<CategoryDto[]> {
    assertNonEmpty(scope.userId, 'userId');

    return this.prismaClient.category.findMany({
      where: { userId: scope.userId },
      orderBy: { name: 'asc' }
    });
  }

  async getCategory(input: CategoryLookup): Promise<CategoryDto> {
    assertNonEmpty(input.userId, 'userId');
    assertNonEmpty(input.id, 'id');

    return this.findOwnedCategoryOrThrow(input);
  }

  async createCategory(input: CreateCategoryInput): Promise<CategoryDto> {
    const payload = normalizeCategoryPayload(input);

    try {
      return await this.prismaClient.category.create({
        data: {
          userId: input.userId,
          ...payload
        }
      });
    } catch (error) {
      mapDuplicateNameError(error);
    }
  }

  async updateCategory(input: UpdateCategoryInput): Promise<CategoryDto> {
    assertNonEmpty(input.id, 'id');
    const payload = normalizeCategoryPayload(input);

    try {
      await this.findOwnedCategoryOrThrow(input);

      return await this.prismaClient.category.update({
        where: {
          id_userId: {
            id: input.id,
            userId: input.userId
          }
        },
        data: payload
      });
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw error;
      }

      mapDuplicateNameError(error);
    }
  }

  async deleteCategory(input: CategoryLookup): Promise<void> {
    assertNonEmpty(input.userId, 'userId');
    assertNonEmpty(input.id, 'id');

    await this.findOwnedCategoryOrThrow(input);

    const [transactionsCount, splitAllocationsCount] = await Promise.all([
      this.prismaClient.transaction.count({
        where: {
          categoryId: input.id,
          userId: input.userId
        }
      }),
      this.prismaClient.splitAllocation.count({
        where: {
          categoryId: input.id
        }
      })
    ]);

    if (transactionsCount > 0 || splitAllocationsCount > 0) {
      throw new ConflictError('Category cannot be deleted while it is referenced by transactions or split allocations.');
    }

    try {
      await this.prismaClient.category.delete({
        where: {
          id_userId: {
            id: input.id,
            userId: input.userId
          }
        }
      });
    } catch (error) {
      mapDeleteConflictError(error);
    }
  }

  private async findOwnedCategoryOrThrow(input: CategoryLookup): Promise<CategoryDto> {
    const category = await this.prismaClient.category.findUnique({
      where: {
        id_userId: {
          id: input.id,
          userId: input.userId
        }
      }
    });

    if (!category) {
      throw new NotFoundError('Category not found.');
    }

    return category;
  }
}
