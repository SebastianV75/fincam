import { CategoryType } from '@prisma/client';

export interface CategoryScope {
  userId: string;
}

export interface CategoryLookup extends CategoryScope {
  id: string;
}

export interface CreateCategoryInput extends CategoryScope {
  name: string;
  type: CategoryType;
}

export interface UpdateCategoryInput extends CategoryLookup {
  name: string;
  type: CategoryType;
}

export interface CategoryDto {
  id: string;
  userId: string;
  name: string;
  type: CategoryType;
}
