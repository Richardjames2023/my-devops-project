import { Prisma } from "@prisma/client";
import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import { calculatePromotionsForCheckout } from "./promotion-checkout.service";
import type { PromotionPreviewInput } from "./promotion-preview.validation";

export async function previewPromotion(input: PromotionPreviewInput, staffId: string) {
  return prisma.$transaction(async tx => {
    const products = await tx.product.findMany({
      where: { id: { in: input.items.map(item => item.productId) }, isActive: true },
      select: { id: true, name: true, categoryId: true, basePrice: true },
    });
    if (products.length !== input.items.length) {
      throw new AppError("One or more selected products do not exist or are inactive", 400);
    }

    const productById = new Map(products.map(product => [product.id, product]));
    const items = input.items.map(line => {
      const product = productById.get(line.productId)!;
      const unitPrice = product.basePrice;
      const totalPrice = unitPrice.mul(line.quantity);
      return {
        productId: product.id,
        categoryId: product.categoryId,
        productName: product.name,
        quantity: line.quantity,
        unitPrice,
        totalPrice,
        discountAmount: new Prisma.Decimal(0),
      };
    });
    const subtotal = items.reduce((sum, item) => sum.plus(item.totalPrice), new Prisma.Decimal(0));
    const deliveryFee = new Prisma.Decimal(input.deliveryFee);
    const result = await calculatePromotionsForCheckout(tx, {
      ...(input.promotionCode ? { promotionCode: input.promotionCode } : {}),
      subtotal,
      deliveryFee,
      items,
      // Preview is not tied to a customer. Per-customer redemption limits are
      // therefore not evaluated; global campaign limits still are.
      customerKey: `admin-promotion-preview:${staffId}`,
    });

    return {
      subtotal,
      deliveryFee,
      discountAmount: result.discountAmount,
      deliveryDiscountAmount: result.deliveryDiscountAmount,
      payableDeliveryFee: deliveryFee.minus(result.deliveryDiscountAmount),
      totalAmount: subtotal.minus(result.discountAmount).plus(deliveryFee.minus(result.deliveryDiscountAmount)),
      items: result.items.map(item => ({
        productId: item.productId,
        productName: item.productName,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        lineSubtotal: item.unitPrice.mul(item.quantity),
        discountAmount: item.discountAmount,
        totalPrice: item.totalPrice,
      })),
      appliedPromotions: result.appliedPromotions.map(applied => ({
        id: applied.promotion.id,
        name: applied.promotion.name,
        applicationMethod: applied.promotion.applicationMethod,
        code: applied.promotion.code,
        discountType: applied.promotion.discountType,
        discountAmount: applied.discountAmount,
        deliveryDiscountAmount: applied.deliveryDiscountAmount,
        isStackable: applied.promotion.isStackable,
      })),
      note: "Preview uses current active product base prices. It does not reserve or redeem a promotion; variant pricing and customer-specific redemption limits are not evaluated.",
    };
  });
}
