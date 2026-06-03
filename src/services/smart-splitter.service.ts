import { ValidationError } from '../errors/app-error';
import {
  SmartSplitRequest,
  SmartSplitter,
  SplitAllocationResult,
  SplitTargetInput
} from '../types/smart-splitter';

function isWholeCent(value: number): boolean {
  return Number.isInteger(value);
}

function assertWholeCent(value: number, fieldName: string): void {
  if (!isWholeCent(value)) {
    throw new ValidationError(`${fieldName} must be a whole cent value.`);
  }
}

function getPrimaryTargets(targets: SplitTargetInput[]): SplitTargetInput[] {
  return targets.filter((target) => target.isPrimary);
}

function validateRequest(input: SmartSplitRequest): void {
  if (!input.userId.trim()) {
    throw new ValidationError('userId is required.');
  }

  assertWholeCent(input.totalCents, 'totalCents');

  if (input.totalCents < 0) {
    throw new ValidationError('totalCents must be greater than or equal to zero.');
  }

  if (input.targets.length === 0) {
    throw new ValidationError('At least one split target is required.');
  }

  const percentageSum = input.targets.reduce((sum, target) => sum + target.percentage, 0);

  if (percentageSum !== 100) {
    throw new ValidationError('Split target percentages must sum to 100.', {
      percentageSum
    });
  }

  for (const target of input.targets) {
    if (!target.accountId.trim()) {
      throw new ValidationError('Each split target must include accountId.');
    }

    if (!Number.isInteger(target.percentage) || target.percentage < 0 || target.percentage > 100) {
      throw new ValidationError('Each split target percentage must be an integer between 0 and 100.');
    }
  }
}

export class SmartSplitterService implements SmartSplitter {
  calculate(input: SmartSplitRequest): SplitAllocationResult[] {
    validateRequest(input);

    const allocations = input.targets.map<SplitAllocationResult>((target) => ({
      accountId: target.accountId,
      categoryId: target.categoryId,
      percentage: target.percentage,
      amountCents: Math.floor((input.totalCents * target.percentage) / 100),
      isRemainderReceiver: false
    }));

    const allocatedTotal = allocations.reduce((sum, allocation) => sum + allocation.amountCents, 0);
    const remainder = input.totalCents - allocatedTotal;

    if (remainder === 0) {
      return allocations;
    }

    const primaryTargets = getPrimaryTargets(input.targets);

    if (primaryTargets.length !== 1) {
      throw new ValidationError('A single primary account is required when a remainder exists.', {
        primaryCount: primaryTargets.length,
        remainder
      });
    }

    const primaryAccountId = primaryTargets[0].accountId;
    const remainderReceiver = allocations.find((allocation) => allocation.accountId === primaryAccountId);

    if (!remainderReceiver) {
      throw new ValidationError('Primary account must match one of the split allocations.');
    }

    remainderReceiver.amountCents += remainder;
    remainderReceiver.isRemainderReceiver = true;

    return allocations;
  }
}

export const smartSplitterService = new SmartSplitterService();
