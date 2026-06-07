import { PrismaClient } from '@prisma/client';
import { Router } from 'express';

import { CategoriesController } from '../controllers/categories.controller';
import { CategoriesService } from '../services/categories.service';

export function createCategoriesRouter(prisma: PrismaClient): Router {
  const router = Router();
  const categoriesService = new CategoriesService(prisma);
  const categoriesController = new CategoriesController(categoriesService);

  router.get('/', categoriesController.listCategories);
  router.get('/:id', categoriesController.getCategory);
  router.post('/', categoriesController.createCategory);
  router.patch('/:id', categoriesController.updateCategory);
  router.delete('/:id', categoriesController.deleteCategory);

  return router;
}
