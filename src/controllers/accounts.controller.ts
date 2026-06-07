import { AccountType } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';

import { ValidationError } from '../errors/app-error';
import { AccountsService } from '../services/accounts.service';
import { CreateAccountInput, UpdateAccountInput } from '../types/accounts';

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseRequiredString(value: unknown, fieldName: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new ValidationError(`${fieldName} is required.`);
  }

  return value.trim();
}

function parseAccountType(value: unknown): AccountType {
  if (typeof value !== 'string' || !Object.values(AccountType).includes(value as AccountType)) {
    throw new ValidationError('type must be one of CHECKING, SAVINGS, CREDIT_CARD, or CASH.');
  }

  return value as AccountType;
}

function parseOptionalBoolean(value: unknown, fieldName: string): boolean | undefined {
  if (value == null) {
    return undefined;
  }

  if (typeof value !== 'boolean') {
    throw new ValidationError(`${fieldName} must be a boolean.`);
  }

  return value;
}

function parseAccountBody(body: unknown): CreateAccountInput {
  if (!isObject(body)) {
    throw new ValidationError('Request body must be a JSON object.');
  }

  return {
    userId: parseRequiredString(body.userId, 'userId'),
    name: parseRequiredString(body.name, 'name'),
    type: parseAccountType(body.type),
    isPrimary: parseOptionalBoolean(body.isPrimary, 'isPrimary')
  };
}

function parseAccountUpdateBody(req: Request): UpdateAccountInput {
  return {
    id: parseRequiredString(req.params.id, 'id'),
    ...parseAccountBody(req.body)
  };
}

function parseAccountLookup(req: Request) {
  return {
    id: parseRequiredString(req.params.id, 'id'),
    userId: parseRequiredString(req.query.userId, 'userId')
  };
}

function parseAccountScope(req: Request) {
  return {
    userId: parseRequiredString(req.query.userId, 'userId')
  };
}

export class AccountsController {
  constructor(private readonly accountsService: AccountsService) {}

  listAccounts = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.accountsService.listAccounts(parseAccountScope(req));

      res.status(200).json({ data: result });
    } catch (error) {
      next(error);
    }
  };

  getAccount = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.accountsService.getAccount(parseAccountLookup(req));

      res.status(200).json({ data: result });
    } catch (error) {
      next(error);
    }
  };

  createAccount = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.accountsService.createAccount(parseAccountBody(req.body));

      res.status(201).json({ data: result });
    } catch (error) {
      next(error);
    }
  };

  updateAccount = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.accountsService.updateAccount(parseAccountUpdateBody(req));

      res.status(200).json({ data: result });
    } catch (error) {
      next(error);
    }
  };

  deleteAccount = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await this.accountsService.deleteAccount(parseAccountLookup(req));

      res.status(204).end();
    } catch (error) {
      next(error);
    }
  };
}
