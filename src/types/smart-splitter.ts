export interface SplitTargetInput {
  accountId: string;
  categoryId?: string;
  percentage: number;
  isPrimary: boolean;
}

export interface SmartSplitRequest {
  userId: string;
  totalCents: number;
  targets: SplitTargetInput[];
}

export interface SplitAllocationResult {
  accountId: string;
  categoryId?: string;
  percentage: number;
  amountCents: number;
  isRemainderReceiver: boolean;
}

export interface SmartSplitter {
  calculate(input: SmartSplitRequest): SplitAllocationResult[];
}

export interface CreateSplitTransactionRequest extends SmartSplitRequest {
  description?: string;
  type: 'INCOME' | 'EXPENSE' | 'TRANSFER';
  occurredAt?: string;
}

export interface CreateSplitTransactionResult {
  transactionId: string;
  userId: string;
  totalCents: number;
  allocations: SplitAllocationResult[];
}
