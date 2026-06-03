import { Prisma, PrismaClient, TransactionType } from '@prisma/client';

import { ValidationError } from '../errors/app-error';
import {
  CreateSplitTransactionRequest,
  CreateSplitTransactionResult,
  SplitAllocationResult
} from '../types/smart-splitter';
import { smartSplitterService, SmartSplitterService } from './smart-splitter.service';

type PrismaTransactionClient = Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>;
const VALID_TRANSACTION_TYPES = new Set<TransactionType>(['INCOME', 'EXPENSE', 'TRANSFER']);

function assertNonEmpty(value: string, fieldName: string): void {
  if (!value.trim()) {
    throw new ValidationError(`${fieldName} is required.`);
  }
}

function assertWholeCent(value: number, fieldName: string): void {
  if (!Number.isInteger(value)) {
    throw new ValidationError(`${fieldName} must be a whole cent value.`);
  }
}

function assertAllocationIntegrity(totalCents: number, allocations: SplitAllocationResult[]): void {
  const allocationsSum = allocations.reduce((sum, allocation) => sum + allocation.amountCents, 0);

  if (allocationsSum !== totalCents) {
    throw new ValidationError('Split allocations must add up to the transaction total.', {
      totalCents,
      allocationsSum
    });
  }

  for (const allocation of allocations) {
    assertWholeCent(allocation.amountCents, 'allocation.amountCents');
  }
}

function parseTransactionType(value: string): TransactionType {
  if (!VALID_TRANSACTION_TYPES.has(value as TransactionType)) {
    throw new ValidationError('type must be one of INCOME, EXPENSE, or TRANSFER.');
  }

  return value as TransactionType;
}

function parseOccurredAt(value?: string): Date | undefined {
  if (value == null) {
    return undefined;
  }

  const parsedDate = new Date(value);

  if (Number.isNaN(parsedDate.getTime())) {
    throw new ValidationError('occurredAt must be a valid ISO-8601 date string.');
  }

  return parsedDate;
}

export class TransactionsService {
  constructor(
    private readonly prismaClient: PrismaClient,
    private readonly splitter: SmartSplitterService = smartSplitterService
  ) {}

  async createSplitTransaction(
    input: CreateSplitTransactionRequest
  ): Promise<CreateSplitTransactionResult> {
    assertNonEmpty(input.userId, 'userId');
    assertWholeCent(input.totalCents, 'totalCents');

    const transactionType = parseTransactionType(input.type);
    const occurredAt = parseOccurredAt(input.occurredAt);

    const allocations = this.splitter.calculate(input);
    assertAllocationIntegrity(input.totalCents, allocations);

    const primaryAllocation = allocations.find((allocation) => allocation.isRemainderReceiver)
      ?? allocations.find((allocation, index) => input.targets[index]?.isPrimary)
      ?? allocations[0];

    return this.prismaClient.$transaction(async (tx) =>
      this.persistSplitTransaction(tx, input, allocations, primaryAllocation.accountId, transactionType, occurredAt)
    );
  }

  private async persistSplitTransaction(
    tx: PrismaTransactionClient,
    input: CreateSplitTransactionRequest,
    allocations: SplitAllocationResult[],
    primaryAccountId: string,
    transactionType: TransactionType,
    occurredAt?: Date
  ): Promise<CreateSplitTransactionResult> {
    await this.assertTargetOwnership(tx, input.userId, allocations);

    const createdTransaction = await tx.transaction.create({
      data: {
        userId: input.userId,
        accountId: primaryAccountId,
        amountCents: input.totalCents,
        description: input.description,
        date: occurredAt,
        type: transactionType,
        isSplit: true,
        splits: {
          create: allocations.map((allocation) => ({
            accountId: allocation.accountId,
            categoryId: allocation.categoryId,
            amountCents: allocation.amountCents,
            percentage: allocation.percentage,
            isRemainderReceiver: allocation.isRemainderReceiver
          }))
        }
      },
      include: {
        splits: true
      }
    });

    return {
      transactionId: createdTransaction.id,
      userId: createdTransaction.userId,
      totalCents: createdTransaction.amountCents,
      allocations: createdTransaction.splits.map((split) => ({
        accountId: split.accountId,
        categoryId: split.categoryId ?? undefined,
        percentage: split.percentage,
        amountCents: split.amountCents,
        isRemainderReceiver: split.isRemainderReceiver
      }))
    };
  }

  private async assertTargetOwnership(
    tx: PrismaTransactionClient,
    userId: string,
    allocations: SplitAllocationResult[]
  ): Promise<void> {
    const accountIds = [...new Set(allocations.map((allocation) => allocation.accountId))];
    const categoryIds = [...new Set(allocations.flatMap((allocation) => allocation.categoryId ? [allocation.categoryId] : []))];

    const [ownedAccounts, ownedCategories] = await Promise.all([
      tx.account.findMany({
        where: {
          userId,
          id: {
            in: accountIds
          }
        },
        select: {
          id: true
        }
      }),
      categoryIds.length === 0
        ? Promise.resolve([])
        : tx.category.findMany({
          where: {
            userId,
            id: {
              in: categoryIds
            }
          },
          select: {
            id: true
          }
        })
    ]);

    const ownedAccountIds = new Set(ownedAccounts.map((account) => account.id));
    const ownedCategoryIds = new Set(ownedCategories.map((category) => category.id));

    for (const accountId of accountIds) {
      if (!ownedAccountIds.has(accountId)) {
        throw new ValidationError('accountId must reference an account owned by userId.', {
          accountId,
          userId
        });
      }
    }

    for (const categoryId of categoryIds) {
      if (!ownedCategoryIds.has(categoryId)) {
        throw new ValidationError('categoryId must reference a category owned by userId.', {
          categoryId,
          userId
        });
      }
    }
  }
}
