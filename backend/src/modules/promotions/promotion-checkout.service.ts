import { Prisma } from "@prisma/client";
import type { Promotion } from "@prisma/client";
import { AppError } from "../../common/errors/AppError";
import { hashCouponCustomerKey } from "../coupons/coupon.service";

type CheckoutPromotionItem = {
  productId: string;
  categoryId: string;
  quantity: number;
  warrantyDuration?: number | null;
  totalPrice: Prisma.Decimal;
  discountAmount: Prisma.Decimal;
};

type AppliedPromotion = {
  promotion: Promotion;
  discountAmount: Prisma.Decimal;
  deliveryDiscountAmount: Prisma.Decimal;
};

function toMinorUnits(value: Prisma.Decimal): number {
  return Number(value.mul(100).toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP).toString());
}

function fromMinorUnits(value: number): Prisma.Decimal {
  return new Prisma.Decimal(value).div(100);
}

function allocateDiscount<T extends { totalPrice: Prisma.Decimal; discountAmount: Prisma.Decimal }>(
  items: T[],
  eligibleIndexes: number[],
  discountMinor: number,
): T[] {
  const eligible = eligibleIndexes.map(index => ({
    index,
    amount: toMinorUnits(items[index]!.totalPrice),
  }));
  const total = eligible.reduce((sum, item) => sum + item.amount, 0);
  if (discountMinor <= 0 || total <= 0) return items;

  const shares = eligible.map(item => {
    const product = BigInt(discountMinor) * BigInt(item.amount);
    return { index: item.index, floor: product / BigInt(total), remainder: product % BigInt(total) };
  });
  let remainder = BigInt(discountMinor) - shares.reduce((sum, share) => sum + share.floor, 0n);
  shares.sort((a, b) => a.remainder === b.remainder
    ? a.index - b.index
    : a.remainder > b.remainder ? -1 : 1);
  for (let i = 0; i < shares.length && remainder > 0n; i++, remainder--) shares[i]!.floor += 1n;
  const allocated = new Map(shares.map(share => [share.index, Number(share.floor)]));

  return items.map((item, index) => {
    const lineDiscount = allocated.get(index) ?? 0;
    if (!lineDiscount) return item;
    return {
      ...item,
      discountAmount: item.discountAmount.plus(fromMinorUnits(lineDiscount)),
      totalPrice: fromMinorUnits(toMinorUnits(item.totalPrice) - lineDiscount),
    };
  });
}

export async function calculatePromotionsForCheckout<T extends CheckoutPromotionItem>(
  tx: Prisma.TransactionClient,
  input: {
    promotionCode?: string;
    subtotal: Prisma.Decimal;
    deliveryFee: Prisma.Decimal;
    items: T[];
    customerKey: string;
  },
): Promise<{
  items: T[];
  discountAmount: Prisma.Decimal;
  deliveryDiscountAmount: Prisma.Decimal;
  appliedPromotions: AppliedPromotion[];
  customerKeyHash: string;
}> {
  const code = input.promotionCode?.trim().toUpperCase();
  const now = new Date();
  const candidates = await tx.promotion.findMany({
    where: {
      status: "ACTIVE",
      startsAt: { lte: now },
      endsAt: { gt: now },
      OR: [
        { applicationMethod: "AUTOMATIC" },
        ...(code ? [{ applicationMethod: "CODE" as const, code }] : []),
      ],
    },
    include: { productTargets: true, categoryTargets: true },
    orderBy: [{ priority: "desc" }, { createdAt: "asc" }, { id: "asc" }],
  });

  if (code && !candidates.some(promotion => promotion.applicationMethod === "CODE" && promotion.code === code)) {
    throw new AppError("This promotion code is invalid or no longer active", 422);
  }

  if (candidates.length === 0) {
    return {
      items: input.items,
      discountAmount: new Prisma.Decimal(0),
      deliveryDiscountAmount: new Prisma.Decimal(0),
      appliedPromotions: [] as AppliedPromotion[],
      customerKeyHash: hashCouponCustomerKey(input.customerKey),
    };
  }

  // Serialize check-and-reserve operations for each campaign in a stable lock order.
  for (const id of candidates.map(item => item.id).sort()) {
    await tx.$queryRaw`SELECT id FROM promotions WHERE id = ${id}::uuid FOR UPDATE`;
  }

  // Re-read after acquiring locks so a concurrent pause, schedule change,
  // code edit, or target update cannot leave checkout using stale campaign data.
  const lockedCandidates = await tx.promotion.findMany({
    where: {
      status: "ACTIVE",
      startsAt: { lte: now },
      endsAt: { gt: now },
      OR: [
        { applicationMethod: "AUTOMATIC" },
        ...(code ? [{ applicationMethod: "CODE" as const, code }] : []),
      ],
    },
    include: { productTargets: true, categoryTargets: true },
    orderBy: [{ priority: "desc" }, { createdAt: "asc" }, { id: "asc" }],
  });

  const promotionIds = lockedCandidates.map(item => item.id);
  await tx.$executeRaw`
    UPDATE promotion_redemptions
    SET status = 'RELEASED', "releasedAt" = CURRENT_TIMESTAMP, "updatedAt" = CURRENT_TIMESTAMP
    WHERE "promotionId" = ANY(${promotionIds}::uuid[])
      AND status = 'RESERVED'
      AND "expiresAt" IS NOT NULL
      AND "expiresAt" <= CURRENT_TIMESTAMP
  `;

  candidates.splice(0, candidates.length, ...lockedCandidates);

  const customerKeyHash = hashCouponCustomerKey(input.customerKey);
  let items = input.items;
  let discountAmount = new Prisma.Decimal(0);
  let deliveryDiscountAmount = new Prisma.Decimal(0);
  const appliedPromotions: AppliedPromotion[] = [];

  for (const candidate of candidates) {
    const isCode = candidate.applicationMethod === "CODE";
    if (isCode && candidate.code !== code) continue;

    const eligibleIndexes = items.flatMap((item, index) => {
      const hasTargets = candidate.productTargets.length > 0 || candidate.categoryTargets.length > 0;
      const matches = !hasTargets ||
        candidate.productTargets.some(target => target.productId === item.productId) ||
        candidate.categoryTargets.some(target => target.categoryId === item.categoryId);
      return matches && toMinorUnits(item.totalPrice) > 0 ? [index] : [];
    });
    const eligibleQuantity = eligibleIndexes.reduce((sum, index) => sum + items[index]!.quantity, 0);
    const eligibleSubtotal = fromMinorUnits(eligibleIndexes.reduce(
      (sum, index) => sum + toMinorUnits(items[index]!.totalPrice), 0,
    ));

    const doesNotQualify =
      input.subtotal.lessThan(candidate.minimumSubtotal) ||
      (candidate.minimumQuantity !== null && eligibleQuantity < candidate.minimumQuantity) ||
      eligibleIndexes.length === 0;
    if (doesNotQualify) {
      if (isCode) throw new AppError("Your cart does not meet the requirements for this promotion", 422);
      continue;
    }

    const redemptions = await tx.promotionRedemption.findMany({
      where: { promotionId: candidate.id, status: { in: ["RESERVED", "REDEEMED"] } },
      select: { customerKeyHash: true },
    });
    if (candidate.usageLimit !== null && redemptions.length >= candidate.usageLimit) {
      if (isCode) throw new AppError("This promotion has reached its usage limit", 409);
      continue;
    }
    const customerUses = redemptions.filter(item => item.customerKeyHash === customerKeyHash).length;
    if (candidate.perCustomerLimit !== null && customerUses >= candidate.perCustomerLimit) {
      if (isCode) throw new AppError("You have reached the usage limit for this promotion", 409);
      continue;
    }

    let lineDiscount = new Prisma.Decimal(0);
    let deliveryDiscount = new Prisma.Decimal(0);
    if (candidate.discountType === "FREE_DELIVERY") {
      const remainingDelivery = input.deliveryFee.minus(deliveryDiscountAmount);
      deliveryDiscount = remainingDelivery.greaterThan(0) ? remainingDelivery : new Prisma.Decimal(0);
    } else {
      const value = candidate.discountValue!;
      lineDiscount = candidate.discountType === "PERCENTAGE"
        ? eligibleSubtotal.mul(value).div(100)
        : value;
      if (candidate.maxDiscountAmount && lineDiscount.greaterThan(candidate.maxDiscountAmount)) {
        lineDiscount = candidate.maxDiscountAmount;
      }
      if (lineDiscount.greaterThan(eligibleSubtotal)) lineDiscount = eligibleSubtotal;
      lineDiscount = fromMinorUnits(toMinorUnits(lineDiscount));
    }

    if (lineDiscount.lessThanOrEqualTo(0) && deliveryDiscount.lessThanOrEqualTo(0)) {
      if (isCode) throw new AppError("This promotion does not apply a discount to your cart", 422);
      continue;
    }

    if (lineDiscount.greaterThan(0)) {
      items = allocateDiscount(items, eligibleIndexes, toMinorUnits(lineDiscount));
      discountAmount = discountAmount.plus(lineDiscount);
    }
    deliveryDiscountAmount = deliveryDiscountAmount.plus(deliveryDiscount);
    appliedPromotions.push({
      promotion: candidate,
      discountAmount: lineDiscount,
      deliveryDiscountAmount: deliveryDiscount,
    });

    if (!candidate.isStackable) break;
  }

  if (code && !appliedPromotions.some(item => item.promotion.applicationMethod === "CODE")) {
    throw new AppError("This promotion cannot be combined with the other active promotions in your cart", 422);
  }

  return { items, discountAmount, deliveryDiscountAmount, appliedPromotions, customerKeyHash };
}

export async function reservePromotionRedemptions(
  tx: Prisma.TransactionClient,
  orderId: string,
  result: Awaited<ReturnType<typeof calculatePromotionsForCheckout>>,
) {
  for (const applied of result.appliedPromotions) {
    await tx.promotionRedemption.create({
      data: {
        promotionId: applied.promotion.id,
        orderId,
        customerKeyHash: result.customerKeyHash,
        discountAmount: applied.discountAmount,
        deliveryDiscountAmount: applied.deliveryDiscountAmount,
        status: "RESERVED",
      },
    });
  }
  if (result.appliedPromotions.length) {
    await tx.$executeRaw`
      UPDATE promotion_redemptions
      SET "expiresAt" = CURRENT_TIMESTAMP + INTERVAL '15 minutes', "updatedAt" = CURRENT_TIMESTAMP
      WHERE "orderId" = ${orderId}::uuid AND status = 'RESERVED'
    `;
  }
}
