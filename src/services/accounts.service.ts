import { Prisma, PrismaClient } from '@prisma/client';

import { ConflictError, NotFoundError, ValidationError } from '../errors/app-error';
import { AccountDto, AccountLookup, AccountScope, CreateAccountInput, UpdateAccountInput } from '../types/accounts';

type PrismaTransactionClient = Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>;

function assertNonEmpty(value: string, fieldName: string): void {
  if (!value.trim()) {
    throw new ValidationError(`${fieldName} is required.`);
  }
}

function normalizeCreateAccountPayload(input: CreateAccountInput) {
  assertNonEmpty(input.userId, 'userId');
  assertNonEmpty(input.name, 'name');

  return {
    name: input.name.trim(),
    type: input.type,
    isPrimary: input.isPrimary ?? false
  };
}

function normalizeUpdateAccountPayload(input: UpdateAccountInput) {
  assertNonEmpty(input.userId, 'userId');
  assertNonEmpty(input.name, 'name');

  return {
    name: input.name.trim(),
    type: input.type,
    isPrimary: input.isPrimary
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
    throw new ConflictError('Account name already exists for this user.');
  }

  throw error;
}

function mapDeleteConflictError(error: unknown): never {
  if (isForeignKeyConstraintError(error)) {
    throw new ConflictError('Account cannot be deleted while it is referenced by transactions or split allocations.');
  }

  throw error;
}

export class AccountsService {
  constructor(private readonly prismaClient: PrismaClient) {}

  private async lockPrimaryAccountScope(
    prisma: PrismaClient | PrismaTransactionClient,
    userId: string
  ): Promise<void> {
    // Serialize primary-account flips per user. The partial unique index remains the last line of defense.
    await prisma.$executeRaw`SELECT pg_advisory_xact_lock(94127, hashtext(${userId}))`;
  }

  async listAccounts(scope: AccountScope): Promise<AccountDto[]> {
    assertNonEmpty(scope.userId, 'userId');

    return this.prismaClient.account.findMany({
      where: { userId: scope.userId },
      orderBy: [{ isPrimary: 'desc' }, { name: 'asc' }]
    });
  }

  async getAccount(input: AccountLookup): Promise<AccountDto> {
    assertNonEmpty(input.userId, 'userId');
    assertNonEmpty(input.id, 'id');

    return this.findOwnedAccountOrThrow(this.prismaClient, input);
  }

  async createAccount(input: CreateAccountInput): Promise<AccountDto> {
    const payload = normalizeCreateAccountPayload(input);

    try {
      if (!payload.isPrimary) {
        return await this.prismaClient.account.create({
          data: {
            userId: input.userId,
            ...payload
          }
        });
      }

      return await this.prismaClient.$transaction(async (tx) => {
        await this.lockPrimaryAccountScope(tx, input.userId);

        await tx.account.updateMany({
          where: {
            userId: input.userId,
            isPrimary: true
          },
          data: {
            isPrimary: false
          }
        });

        return tx.account.create({
          data: {
            userId: input.userId,
            ...payload
          }
        });
      });
    } catch (error) {
      mapDuplicateNameError(error);
    }
  }

  async updateAccount(input: UpdateAccountInput): Promise<AccountDto> {
    assertNonEmpty(input.id, 'id');
    const payload = normalizeUpdateAccountPayload(input);

    try {
      if (payload.isPrimary !== true) {
        await this.findOwnedAccountOrThrow(this.prismaClient, input);

        return await this.prismaClient.account.update({
          where: {
            id_userId: {
              id: input.id,
              userId: input.userId
            }
          },
          data: payload
        });
      }

      return await this.prismaClient.$transaction(async (tx) => {
        await this.lockPrimaryAccountScope(tx, input.userId);

        await this.findOwnedAccountOrThrow(tx, input);

        await tx.account.updateMany({
          where: {
            userId: input.userId,
            isPrimary: true,
            NOT: {
              id: input.id
            }
          },
          data: {
            isPrimary: false
          }
        });

        return tx.account.update({
          where: {
            id_userId: {
              id: input.id,
              userId: input.userId
            }
          },
          data: payload
        });
      });
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw error;
      }

      mapDuplicateNameError(error);
    }
  }

  async deleteAccount(input: AccountLookup): Promise<void> {
    assertNonEmpty(input.userId, 'userId');
    assertNonEmpty(input.id, 'id');

    await this.findOwnedAccountOrThrow(this.prismaClient, input);

    const [transactionsCount, splitAllocationsCount] = await Promise.all([
      this.prismaClient.transaction.count({
        where: {
          accountId: input.id,
          userId: input.userId
        }
      }),
      this.prismaClient.splitAllocation.count({
        where: {
          accountId: input.id
        }
      })
    ]);

    if (transactionsCount > 0 || splitAllocationsCount > 0) {
      throw new ConflictError('Account cannot be deleted while it is referenced by transactions or split allocations.');
    }

    try {
      await this.prismaClient.account.delete({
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

  private async findOwnedAccountOrThrow(
    prisma: PrismaClient | PrismaTransactionClient,
    input: AccountLookup
  ): Promise<AccountDto> {
    const account = await prisma.account.findUnique({
      where: {
        id_userId: {
          id: input.id,
          userId: input.userId
        }
      }
    });

    if (!account) {
      throw new NotFoundError('Account not found.');
    }

    return account;
  }
}
