import { PrismaClient } from '@prisma/client';
import { Router } from 'express';

import { AccountsController } from '../controllers/accounts.controller';
import { AccountsService } from '../services/accounts.service';

export function createAccountsRouter(prisma: PrismaClient): Router {
  const router = Router();
  const accountsService = new AccountsService(prisma);
  const accountsController = new AccountsController(accountsService);

  router.get('/', accountsController.listAccounts);
  router.get('/:id', accountsController.getAccount);
  router.post('/', accountsController.createAccount);
  router.patch('/:id', accountsController.updateAccount);
  router.delete('/:id', accountsController.deleteAccount);

  return router;
}
