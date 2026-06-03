import { Router } from 'express';
import { PrismaClient } from '@prisma/client';

import { TransactionsController } from '../controllers/transactions.controller';
import { TransactionsService } from '../services/transactions.service';

export function createTransactionsRouter(prisma: PrismaClient): Router {
  const router = Router();
  const transactionsService = new TransactionsService(prisma);
  const transactionsController = new TransactionsController(transactionsService);

  router.post('/split', transactionsController.createSplitTransaction);

  return router;
}
