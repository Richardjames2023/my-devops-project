import { Prisma, PromotionStatus } from "@prisma/client";
import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import { createAuditLog } from "../../common/utils/audit-log";
import type { CreatePromotionInput, UpdatePromotionInput } from "./promotion.validation";

function decimal(value: string) {
  return new Prisma.Decimal(value);
}

function auditValues(value: {
  name: string; applicationMethod: string; code: string | null;
  discountType: string; discountValue: Prisma.Decimal | null;
  maxDiscountAmount: Prisma.Decimal | null; minimumSubtotal: Prisma.Decimal;
  minimumQuantity: number | null; usageLimit: number | null;
  perCustomerLimit: number | null; priority: number; isFeatured: boolean;
  storefrontPriority: number; isStackable: boolean;
  startsAt: Date; endsAt: Date; status: string;
}) {
  return {
    name: value.name, applicationMethod: value.applicationMethod, code: value.code,
    discountType: value.discountType, discountValue: value.discountValue?.toString() ?? null,
    maxDiscountAmount: value.maxDiscountAmount?.toString() ?? null,
    minimumSubtotal: value.minimumSubtotal.toString(), minimumQuantity: value.minimumQuantity,
    usageLimit: value.usageLimit, perCustomerLimit: value.perCustomerLimit,
    priority: value.priority, isFeatured: value.isFeatured,
    storefrontPriority: value.storefrontPriority, isStackable: value.isStackable,
    startsAt: value.startsAt.toISOString(), endsAt: value.endsAt.toISOString(), status: value.status,
  } satisfies Prisma.InputJsonObject;
}

function promotionData(input: CreatePromotionInput | UpdatePromotionInput) {
  return {
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.applicationMethod !== undefined ? { applicationMethod: input.applicationMethod } : {}),
    ...(input.code !== undefined ? { code: input.code?.trim().toUpperCase() ?? null } : {}),
    ...(input.discountType !== undefined ? { discountType: input.discountType } : {}),
    ...(input.discountValue !== undefined ? { discountValue: input.discountValue == null ? null : decimal(input.discountValue) } : {}),
    ...(input.maxDiscountAmount !== undefined ? { maxDiscountAmount: input.maxDiscountAmount == null ? null : decimal(input.maxDiscountAmount) } : {}),
    ...(input.minimumSubtotal !== undefined ? { minimumSubtotal: decimal(input.minimumSubtotal) } : {}),
    ...(input.minimumQuantity !== undefined ? { minimumQuantity: input.minimumQuantity } : {}),
    ...(input.usageLimit !== undefined ? { usageLimit: input.usageLimit } : {}),
    ...(input.perCustomerLimit !== undefined ? { perCustomerLimit: input.perCustomerLimit } : {}),
    ...(input.priority !== undefined ? { priority: input.priority } : {}),
    ...(input.isFeatured !== undefined ? { isFeatured: input.isFeatured } : {}),
    ...(input.storefrontPriority !== undefined ? { storefrontPriority: input.storefrontPriority } : {}),
    ...(input.isStackable !== undefined ? { isStackable: input.isStackable } : {}),
    ...(input.startsAt !== undefined ? { startsAt: new Date(input.startsAt) } : {}),
    ...(input.endsAt !== undefined ? { endsAt: new Date(input.endsAt) } : {}),
    ...(input.status !== undefined ? { status: input.status } : {}),
  };
}

async function validateTargets(tx: Prisma.TransactionClient, productIds: string[], categoryIds: string[]) {
  if (productIds.length) {
    const count = await tx.product.count({ where: { id: { in: productIds } } });
    if (count !== new Set(productIds).size) throw new AppError("One or more selected products do not exist", 400);
  }
  if (categoryIds.length) {
    const count = await tx.category.count({ where: { id: { in: categoryIds } } });
    if (count !== new Set(categoryIds).size) throw new AppError("One or more selected categories do not exist", 400);
  }
}

export async function createPromotion(
  input: CreatePromotionInput, staffId: string,
  metadata: { ipAddress?: string; userAgent?: string } = {},
) {
  try {
    return await prisma.$transaction(async tx => {
      const productIds = input.productIds ?? [];
      const categoryIds = input.categoryIds ?? [];
      await validateTargets(tx, productIds, categoryIds);
      const promotion = await tx.promotion.create({
        data: {
          ...promotionData(input),
          name: input.name,
          applicationMethod: input.applicationMethod,
          discountType: input.discountType,
          minimumSubtotal: decimal(input.minimumSubtotal),
          priority: input.priority,
          isFeatured: input.isFeatured,
          storefrontPriority: input.storefrontPriority,
          isStackable: input.isStackable,
          startsAt: new Date(input.startsAt),
          endsAt: new Date(input.endsAt),
          status: input.status,
          createdByStaffAccountId: staffId,
          productTargets: { create: productIds.map(productId => ({ productId })) },
          categoryTargets: { create: categoryIds.map(categoryId => ({ categoryId })) },
        },
        include: { productTargets: true, categoryTargets: true },
      });
      await createAuditLog(tx, {
        staffAccountId: staffId, action: "PROMOTION_CREATED", entity: "Promotion",
        entityId: promotion.id, newValues: {
          ...auditValues(promotion), productIds, categoryIds,
        }, ...metadata,
      });
      return promotion;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AppError("A promotion with this code already exists", 409);
    }
    throw error;
  }
}

export async function listPromotions(query: {
  page: number; limit: number; status?: PromotionStatus; applicationMethod?: "AUTOMATIC" | "CODE";
}) {
  const where: Prisma.PromotionWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.applicationMethod ? { applicationMethod: query.applicationMethod } : {}),
  };
  const [promotions, total] = await prisma.$transaction([
    prisma.promotion.findMany({
      where, include: { _count: { select: { redemptions: true, productTargets: true, categoryTargets: true } } },
      orderBy: [{ priority: "desc" }, { createdAt: "desc" }],
      skip: (query.page - 1) * query.limit, take: query.limit,
    }),
    prisma.promotion.count({ where }),
  ]);
  return { promotions, pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) } };
}

export async function getPromotion(id: string) {
  const promotion = await prisma.promotion.findUnique({
    where: { id },
    include: {
      productTargets: { include: { product: { select: { id: true, name: true, slug: true } } } },
      categoryTargets: { include: { category: { select: { id: true, name: true, slug: true } } } },
      _count: { select: { redemptions: true } },
    },
  });
  if (!promotion) throw new AppError("Promotion not found", 404);
  return promotion;
}

export async function updatePromotion(
  id: string, input: UpdatePromotionInput, staffId: string,
  metadata: { ipAddress?: string; userAgent?: string } = {},
) {
  try {
    return await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM promotions WHERE id = ${id}::uuid FOR UPDATE`;
      const existing = await tx.promotion.findUnique({ where: { id }, include: { productTargets: true, categoryTargets: true } });
      if (!existing) throw new AppError("Promotion not found", 404);
      await tx.$executeRaw`
        UPDATE promotion_redemptions
        SET status = 'RELEASED', "releasedAt" = CURRENT_TIMESTAMP, "updatedAt" = CURRENT_TIMESTAMP
        WHERE "promotionId" = ${id}::uuid
          AND status = 'RESERVED'
          AND "expiresAt" IS NOT NULL
          AND "expiresAt" <= CURRENT_TIMESTAMP
      `;

      const nextStart = input.startsAt === undefined ? existing.startsAt : new Date(input.startsAt);
      const nextEnd = input.endsAt === undefined ? existing.endsAt : new Date(input.endsAt);
      if (nextEnd <= nextStart) throw new AppError("End date must be later than start date", 400);

      // Validate the effective campaign state, not only fields present in a PATCH.
      // This prevents partial updates from creating invalid method/code/discount combinations.
      const nextMethod = input.applicationMethod ?? existing.applicationMethod;
      const nextCode = input.code !== undefined ? input.code?.trim().toUpperCase() ?? null : existing.code;
      const nextDiscountType = input.discountType ?? existing.discountType;
      const nextDiscountValue = input.discountValue !== undefined
        ? input.discountValue === null ? null : decimal(input.discountValue)
        : existing.discountValue;
      const nextMaxDiscount = input.maxDiscountAmount !== undefined
        ? input.maxDiscountAmount === null ? null : decimal(input.maxDiscountAmount)
        : existing.maxDiscountAmount;

      if (nextMethod === "CODE" && !nextCode) {
        throw new AppError("A code is required for code-based promotions", 400);
      }
      if (nextMethod === "AUTOMATIC" && nextCode) {
        throw new AppError("Automatic promotions cannot have a code; clear the code when changing the method", 400);
      }
      if (nextDiscountType === "FREE_DELIVERY") {
        if (nextDiscountValue !== null) {
          throw new AppError("Free delivery promotions must not have a discount value; set discountValue to null", 400);
        }
        if (nextMaxDiscount !== null) {
          throw new AppError("Free delivery promotions cannot use a maximum discount amount", 400);
        }
      } else if (
        nextDiscountValue === null ||
        nextDiscountValue.lessThanOrEqualTo(0) ||
        (nextDiscountType === "PERCENTAGE" && nextDiscountValue.greaterThan(100))
      ) {
        throw new AppError("The discount value is invalid for the selected discount type", 400);
      }

      if (input.usageLimit !== undefined && input.usageLimit !== null) {
        const activeUsage = await tx.promotionRedemption.count({
          where: { promotionId: id, status: { in: ["RESERVED", "REDEEMED"] } },
        });
        if (input.usageLimit < activeUsage) {
          throw new AppError("Usage limit cannot be lower than existing reservations and redemptions", 409);
        }
      }

      const productIds = input.productIds;
      const categoryIds = input.categoryIds;
      if (productIds !== undefined || categoryIds !== undefined) {
        await validateTargets(tx, productIds ?? existing.productTargets.map(x => x.productId), categoryIds ?? existing.categoryTargets.map(x => x.categoryId));
      }
      const promotion = await tx.promotion.update({ where: { id }, data: {
        ...promotionData(input),
        ...(productIds !== undefined ? { productTargets: { deleteMany: {}, create: productIds.map(productId => ({ productId })) } } : {}),
        ...(categoryIds !== undefined ? { categoryTargets: { deleteMany: {}, create: categoryIds.map(categoryId => ({ categoryId })) } } : {}),
      }, include: { productTargets: true, categoryTargets: true } });
      await createAuditLog(tx, {
        staffAccountId: staffId, action: "PROMOTION_UPDATED", entity: "Promotion", entityId: id,
        oldValues: auditValues(existing),
        newValues: { ...auditValues(promotion), productIds: promotion.productTargets.map(x => x.productId), categoryIds: promotion.categoryTargets.map(x => x.categoryId) },
        ...metadata,
      });
      return promotion;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AppError("A promotion with this code already exists", 409);
    }
    throw error;
  }
}


export async function retirePromotion(
  id: string, staffId: string,
  metadata: { ipAddress?: string; userAgent?: string } = {},
) {
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM promotions WHERE id = ${id}::uuid FOR UPDATE`;
    const existing = await tx.promotion.findUnique({
      where: { id },
      include: { productTargets: true, categoryTargets: true },
    });
    if (!existing) throw new AppError("Promotion not found", 404);
    if (existing.status === "ENDED") {
      return tx.promotion.findUniqueOrThrow({
        where: { id },
        include: { productTargets: true, categoryTargets: true, _count: { select: { redemptions: true } } },
      });
    }

    // Retiring prevents new checkout applications. Existing valid reservations
    // are deliberately retained so an in-flight payment can complete safely.
    await tx.$executeRaw`
      UPDATE promotion_redemptions
      SET status = 'RELEASED', "releasedAt" = CURRENT_TIMESTAMP, "updatedAt" = CURRENT_TIMESTAMP
      WHERE "promotionId" = ${id}::uuid
        AND status = 'RESERVED'
        AND "expiresAt" IS NOT NULL
        AND "expiresAt" <= CURRENT_TIMESTAMP
    `;
    const promotion = await tx.promotion.update({
      where: { id },
      data: { status: "ENDED" },
      include: { productTargets: true, categoryTargets: true, _count: { select: { redemptions: true } } },
    });
    await createAuditLog(tx, {
      staffAccountId: staffId,
      action: "PROMOTION_RETIRED",
      entity: "Promotion",
      entityId: id,
      oldValues: auditValues(existing),
      newValues: auditValues(promotion),
      ...metadata,
    });
    return promotion;
  });
}


/**
 * Public storefront feed for automatic percentage campaigns.
 * Cart-threshold, code-only, fixed-amount and free-delivery campaigns are
 * intentionally excluded because they cannot be represented as a reliable
 * per-product markdown in the announcement strip.
 */
export async function listStorefrontPromotions() {
  const now = new Date();
  const promotions = await prisma.promotion.findMany({
    where: {
      status: "ACTIVE",
      applicationMethod: "AUTOMATIC",
      discountType: "PERCENTAGE",
      discountValue: { gt: 0 },
      minimumSubtotal: 0,
      minimumQuantity: null,
      startsAt: { lte: now },
      endsAt: { gt: now },
    },
    orderBy: [
      { isFeatured: "desc" },
      { storefrontPriority: "desc" },
      { priority: "desc" },
      { createdAt: "asc" },
      { id: "asc" },
    ],
    include: {
      productTargets: {
        where: {
          product: { isActive: true, category: { isActive: true } },
        },
        include: {
          product: {
            select: {
              id: true, name: true, slug: true, basePrice: true,
              compareAtPrice: true,
              images: {
                where: { productVariantId: null },
                orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }, { createdAt: "asc" }],
                take: 1,
                select: { url: true, altText: true },
              },
            },
          },
        },
      },
      categoryTargets: {
        include: {
          category: {
            select: {
              isActive: true,
              products: {
                where: { isActive: true },
                select: {
                  id: true, name: true, slug: true, basePrice: true,
                  compareAtPrice: true,
                  images: {
                    where: { productVariantId: null },
                    orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }, { createdAt: "asc" }],
                    take: 1,
                    select: { url: true, altText: true },
                  },
                },
              },
            },
          },
        },
      },
      _count: {
        select: {
          redemptions: {
            where: { status: { in: ["RESERVED", "REDEEMED"] } },
          },
        },
      },
    },
  });

  const feed = [];
  for (const promotion of promotions) {
    if (promotion.usageLimit !== null && promotion._count.redemptions >= promotion.usageLimit) continue;

    const targetedProducts = [
      ...promotion.productTargets.map((target) => target.product),
      ...promotion.categoryTargets.flatMap((target) =>
        target.category.isActive ? target.category.products : [],
      ),
    ];
    // Campaigns without explicit product/category targets apply to the whole
    // active catalog, matching checkout eligibility semantics.
    const products = targetedProducts.length > 0
      ? targetedProducts
      : await prisma.product.findMany({
          where: { isActive: true, category: { isActive: true } },
          select: {
            id: true, name: true, slug: true, basePrice: true,
            compareAtPrice: true,
            images: {
              where: { productVariantId: null },
              orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }, { createdAt: "asc" }],
              take: 1,
              select: { url: true, altText: true },
            },
          },
        });
    const uniqueProducts = new Map(products.map((product) => [product.id, product]));

    for (const product of uniqueProducts.values()) {
      const price = Number(product.basePrice);
      if (!Number.isFinite(price) || price <= 0) continue;
      const rawDiscount = price * Number(promotion.discountValue) / 100;
      const discount = promotion.maxDiscountAmount === null
        ? rawDiscount
        : Math.min(rawDiscount, Number(promotion.maxDiscountAmount));
      const salePrice = Math.max(price - discount, 0);
      if (discount <= 0 || salePrice >= price) continue;

      feed.push({
        promotionId: promotion.id,
        promotionName: promotion.name,
        priority: promotion.priority,
        isFeatured: promotion.isFeatured,
        storefrontPriority: promotion.storefrontPriority,
        discountType: "PERCENTAGE" as const,
        discountValue: Number(promotion.discountValue),
        maxDiscountAmount: promotion.maxDiscountAmount?.toFixed(2) ?? null,
        product: {
          id: product.id,
          name: product.name,
          slug: product.slug,
          price: product.basePrice.toFixed(2),
          promotionalPrice: salePrice.toFixed(2),
          discountAmount: discount.toFixed(2),
          image: product.images[0] ?? null,
        },
        startsAt: promotion.startsAt,
        endsAt: promotion.endsAt,
      });
    }
  }

  return feed;
}
