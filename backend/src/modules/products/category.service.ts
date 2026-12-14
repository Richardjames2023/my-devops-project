import { Prisma } from "@prisma/client";
import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import type {
  CreateCategoryInput,
  UpdateCategoryInput,
} from "./category.validation";

const MAX_CATEGORY_DEPTH = 4;

type CategoryNode = { id: string; parentId: string | null };

async function lockCategoryTree(tx: Prisma.TransactionClient): Promise<CategoryNode[]> {
  await tx.$queryRaw`SELECT id FROM categories ORDER BY id FOR UPDATE`;
  return tx.category.findMany({ select: { id: true, parentId: true } });
}

function assertValidParent(
  nodes: CategoryNode[],
  parentId: string | null | undefined,
  categoryId?: string,
): void {
  if (parentId === undefined || parentId === null) return;
  if (parentId === categoryId) {
    throw new AppError("A category cannot be its own parent", 400);
  }

  const byId = new Map(nodes.map(node => [node.id, node]));
  const ancestors = new Set<string>();
  let cursor: string | null = parentId;
  let parentDepth = 0;

  while (cursor) {
    if (ancestors.has(cursor) || cursor === categoryId) {
      throw new AppError("Moving this category would create a hierarchy cycle", 400);
    }
    const parent = byId.get(cursor);
    if (!parent) throw new AppError("Parent category not found", 404);
    ancestors.add(cursor);
    parentDepth += 1;
    cursor = parent.parentId;
  }

  const newDepth = parentDepth + 1;
  if (newDepth > MAX_CATEGORY_DEPTH) {
    throw new AppError(`Categories can be nested up to ${MAX_CATEGORY_DEPTH} levels`, 400);
  }

  if (categoryId) {
    const childrenByParent = new Map<string, string[]>();
    for (const node of nodes) {
      if (!node.parentId) continue;
      const children = childrenByParent.get(node.parentId) ?? [];
      children.push(node.id);
      childrenByParent.set(node.parentId, children);
    }
    let maxDescendantDepth = 0;
    const queue: Array<{ id: string; depth: number }> = [{ id: categoryId, depth: 0 }];
    const visited = new Set<string>();
    while (queue.length) {
      const current = queue.shift()!;
      if (visited.has(current.id)) throw new AppError("Existing category hierarchy contains a cycle", 409);
      visited.add(current.id);
      maxDescendantDepth = Math.max(maxDescendantDepth, current.depth);
      for (const childId of childrenByParent.get(current.id) ?? []) {
        queue.push({ id: childId, depth: current.depth + 1 });
      }
    }
    if (newDepth + maxDescendantDepth > MAX_CATEGORY_DEPTH) {
      throw new AppError("Moving this category would place its subcategories beyond the four-level limit", 400);
    }
  }
}

async function assertParentActive(tx: Prisma.TransactionClient, parentId: string | null | undefined) {
  if (!parentId) return;
  const parent = await tx.category.findUnique({
    where: { id: parentId },
    select: { id: true, isActive: true },
  });
  if (!parent) throw new AppError("Parent category not found", 404);
  if (!parent.isActive) throw new AppError("A subcategory must have an active parent", 400);
}

export async function listActiveCategories() {
  return prisma.category.findMany({
    where: {
      isActive: true,
      OR: [
        { products: { some: { isActive: true } } },
        { children: { some: { isActive: true } } },
      ],
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: {
      id: true,
      parentId: true,
      name: true,
      slug: true,
      description: true,
      sortOrder: true,
      _count: { select: { products: { where: { isActive: true } } } },
    },
  }).then(categories => categories.map(({ _count, ...category }) => ({
    ...category,
    productCount: _count.products,
  })));
}

export async function listAdminCategories() {
  return prisma.category.findMany({
    orderBy: [{ parentId: "asc" }, { sortOrder: "asc" }, { name: "asc" }, { id: "asc" }],
    include: {
      parent: { select: { id: true, name: true, slug: true } },
      _count: { select: { products: true, children: true } },
    },
  });
}

export async function createCategory(input: CreateCategoryInput) {
  return prisma.$transaction(async tx => {
    const nodes = await lockCategoryTree(tx);
    assertValidParent(nodes, input.parentId ?? null);
    await assertParentActive(tx, input.parentId ?? null);

    const [sameName, sameSlug] = await Promise.all([
      tx.category.findUnique({ where: { name: input.name } }),
      tx.category.findUnique({ where: { slug: input.slug } }),
    ]);
    if (sameName) throw new AppError("A category with this name already exists", 409);
    if (sameSlug) throw new AppError("A category with this slug already exists", 409);

    return tx.category.create({
      data: {
        name: input.name,
        slug: input.slug,
        description: input.description ?? null,
        parentId: input.parentId ?? null,
        sortOrder: input.sortOrder ?? 0,
        requiresBatchTracking: input.requiresBatchTracking ?? false,
        requiresExpiryTracking: input.requiresExpiryTracking ?? false,
        requiresSerialTracking: input.requiresSerialTracking ?? false,
      },
      include: { parent: { select: { id: true, name: true, slug: true } } },
    });
  });
}

export async function updateCategory(categoryId: string, input: UpdateCategoryInput) {
  return prisma.$transaction(async tx => {
    const nodes = await lockCategoryTree(tx);
    const current = await tx.category.findUnique({ where: { id: categoryId } });
    if (!current) throw new AppError("Category not found", 404);

    if (input.parentId !== undefined) {
      assertValidParent(nodes, input.parentId, categoryId);
      await assertParentActive(tx, input.parentId);
    }

    if (input.name && input.name !== current.name) {
      const existing = await tx.category.findUnique({ where: { name: input.name } });
      if (existing) throw new AppError("A category with this name already exists", 409);
    }
    if (input.slug && input.slug !== current.slug) {
      const existing = await tx.category.findUnique({ where: { slug: input.slug } });
      if (existing) throw new AppError("A category with this slug already exists", 409);
    }

    return tx.category.update({
      where: { id: categoryId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.slug !== undefined ? { slug: input.slug } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.parentId !== undefined ? { parentId: input.parentId } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
        ...(input.requiresBatchTracking !== undefined ? { requiresBatchTracking: input.requiresBatchTracking } : {}),
        ...(input.requiresExpiryTracking !== undefined ? { requiresExpiryTracking: input.requiresExpiryTracking } : {}),
        ...(input.requiresSerialTracking !== undefined ? { requiresSerialTracking: input.requiresSerialTracking } : {}),
      },
      include: { parent: { select: { id: true, name: true, slug: true } } },
    });
  });
}

export async function setCategoryActive(categoryId: string, isActive: boolean) {
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM categories WHERE id = ${categoryId}::uuid FOR UPDATE`;
    const category = await tx.category.findUnique({
      where: { id: categoryId },
      select: { id: true, parentId: true },
    });
    if (!category) throw new AppError("Category not found", 404);

    if (isActive && category.parentId) {
      await assertParentActive(tx, category.parentId);
    }

    if (!isActive) {
      const [activeProducts, activeChildren] = await Promise.all([
        tx.product.count({ where: { categoryId, isActive: true } }),
        tx.category.count({ where: { parentId: categoryId, isActive: true } }),
      ]);
      if (activeProducts > 0) {
        throw new AppError("Deactivate or move active products before deactivating this category", 409);
      }
      if (activeChildren > 0) {
        throw new AppError("Deactivate or move active subcategories before deactivating this category", 409);
      }
    }

    return tx.category.update({ where: { id: categoryId }, data: { isActive } });
  });
}

export async function deactivateCategory(categoryId: string) {
  return setCategoryActive(categoryId, false);
}
