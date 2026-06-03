import { Request, Response, NextFunction } from 'express';

import { ValidationError } from '../errors/app-error';
import { TransactionsService } from '../services/transactions.service';
import { CreateSplitTransactionRequest, SplitTargetInput } from '../types/smart-splitter';

const VALID_TRANSACTION_TYPES = new Set<CreateSplitTransactionRequest['type']>(['INCOME', 'EXPENSE', 'TRANSFER']);

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseTargets(value: unknown): SplitTargetInput[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new ValidationError('targets must be a non-empty array.');
  }

  return value.map((target, index) => {
    if (!isObject(target)) {
      throw new ValidationError(`targets[${index}] must be an object.`);
    }

    return {
      accountId: String(target.accountId ?? ''),
      categoryId: target.categoryId == null ? undefined : String(target.categoryId),
      percentage: Number(target.percentage),
      isPrimary: Boolean(target.isPrimary)
    };
  });
}

function parseTransactionType(value: unknown): CreateSplitTransactionRequest['type'] {
  const parsedValue = String(value ?? 'EXPENSE');

  if (!VALID_TRANSACTION_TYPES.has(parsedValue as CreateSplitTransactionRequest['type'])) {
    throw new ValidationError('type must be one of INCOME, EXPENSE, or TRANSFER.');
  }

  return parsedValue as CreateSplitTransactionRequest['type'];
}

function parseOccurredAt(value: unknown): string | undefined {
  if (value == null) {
    return undefined;
  }

  const parsedValue = String(value);

  if (Number.isNaN(new Date(parsedValue).getTime())) {
    throw new ValidationError('occurredAt must be a valid ISO-8601 date string.');
  }

  return parsedValue;
}

function parseCreateSplitTransactionRequest(body: unknown): CreateSplitTransactionRequest {
  if (!isObject(body)) {
    throw new ValidationError('Request body must be a JSON object.');
  }

  return {
    userId: String(body.userId ?? ''),
    totalCents: Number(body.totalCents),
    description: body.description == null ? undefined : String(body.description),
    type: parseTransactionType(body.type),
    occurredAt: parseOccurredAt(body.occurredAt),
    targets: parseTargets(body.targets)
  };
}

export class TransactionsController {
  constructor(private readonly transactionsService: TransactionsService) {}

  createSplitTransaction = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const input = parseCreateSplitTransactionRequest(req.body);
      const result = await this.transactionsService.createSplitTransaction(input);

      res.status(201).json({
        data: result
      });
    } catch (error) {
      next(error);
    }
  };
}
