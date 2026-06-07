import express, { NextFunction, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';

import { AppError } from './errors/app-error';
import { createAccountsRouter } from './routes/accounts.routes';
import { createCategoriesRouter } from './routes/categories.routes';
import { createTransactionsRouter } from './routes/transactions.routes';

export function createApp(prisma: PrismaClient) {
  const app = express();

  app.use(express.json());

  app.get('/', (_req, res) => {
    res.json({
      name: 'fincam-api',
      status: 'ok'
    });
  });

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok'
    });
  });

  app.use('/accounts', createAccountsRouter(prisma));
  app.use('/categories', createCategoriesRouter(prisma));
  app.use('/transactions', createTransactionsRouter(prisma));

  app.use((error: Error, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof AppError) {
      res.status(error.statusCode).json({
        error: error.name,
        message: error.message,
        details: error.details
      });
      return;
    }

    res.status(500).json({
      error: 'InternalServerError',
      message: 'An unexpected error occurred.'
    });
  });

  return app;
}
