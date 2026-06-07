import { AccountType } from '@prisma/client';

export interface AccountScope {
  userId: string;
}

export interface AccountLookup extends AccountScope {
  id: string;
}

export interface CreateAccountInput extends AccountScope {
  name: string;
  type: AccountType;
  isPrimary?: boolean;
}

export interface UpdateAccountInput extends AccountLookup {
  name: string;
  type: AccountType;
  isPrimary?: boolean;
}

export interface AccountDto {
  id: string;
  userId: string;
  name: string;
  type: AccountType;
  isPrimary: boolean;
  balanceCents: number;
}
