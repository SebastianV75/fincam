import { CategoryType } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';

import { ValidationError } from '../errors/app-error';
import { CategoriesService } from '../services/categories.service';
import { CreateCategoryInput, UpdateCategoryInput } from '../types/categories';

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseRequiredString(value: unknown, fieldName: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new ValidationError(`${fieldName} is required.`);
  }

  return value.trim();
}

function parseCategoryType(value: unknown): CategoryType {
  if (typeof value !== 'string' || !Object.values(CategoryType).includes(value as CategoryType)) {
    throw new ValidationError('type must be one of INCOME or EXPENSE.');
  }

  return value as CategoryType;
}

function parseCategoryBody(body: unknown): CreateCategoryInput {
  if (!isObject(body)) {
    throw new ValidationError('Request body must be a JSON object.');
  }

  return {
    userId: parseRequiredString(body.userId, 'userId'),
    name: parseRequiredString(body.name, 'name'),
    type: parseCategoryType(body.type)
  };
}

function parseCategoryUpdateBody(req: Request): UpdateCategoryInput {
  return {
    id: parseRequiredString(req.params.id, 'id'),
    ...parseCategoryBody(req.body)
  };
}

function parseCategoryLookup(req: Request) {
  return {
    id: parseRequiredString(req.params.id, 'id'),
    userId: parseRequiredString(req.query.userId, 'userId')
  };
}

function parseCategoryScope(req: Request) {
  return {
    userId: parseRequiredString(req.query.userId, 'userId')
  };
}

export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  listCategories = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.categoriesService.listCategories(parseCategoryScope(req));

      res.status(200).json({ data: result });
    } catch (error) {
      next(error);
    }
  };

  getCategory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.categoriesService.getCategory(parseCategoryLookup(req));

      res.status(200).json({ data: result });
    } catch (error) {
      next(error);
    }
  };

  createCategory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.categoriesService.createCategory(parseCategoryBody(req.body));

      res.status(201).json({ data: result });
    } catch (error) {
      next(error);
    }
  };

  updateCategory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.categoriesService.updateCategory(parseCategoryUpdateBody(req));

      res.status(200).json({ data: result });
    } catch (error) {
      next(error);
    }
  };

  deleteCategory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await this.categoriesService.deleteCategory(parseCategoryLookup(req));

      res.status(204).end();
    } catch (error) {
      next(error);
    }
  };
}
