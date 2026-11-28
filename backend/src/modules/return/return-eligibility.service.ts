import { Prisma } from "@prisma/client";
import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import { hashGuestOrderAccessToken } from "../orders/guest-order-access";

const RETURN_WINDOW_DAYS = 7;
const ACTIVE_RETURN_STATUSES = [
  "PENDING",
  "UNDER_REVIEW",
  "APPROVED",
  "RECEIVED",
  "INSPECTED",
] as const;

type Access = { userId: string } | { guestAccessToken: string };

function addReturnWindow(deliveredAt: Date): Date {
  const deadline = new Date(deliveredAt);
  deadline.setDate(deadline.getDate() + RETURN_WINDOW_DAYS);
  return deadline;
}

/**
 * Read-only eligibility preview. createReturnRequest repeats all checks under
 * an order row lock/serializable transaction; this response is never authority
 * to create a return.
 *
 * For an order item split across packages, the current ReturnItem model cannot
 * allocate requested quantities to individual package deliveries. Until that
 * allocation is modelled, use the earliest delivered package date for that
 * order item so a later package cannot extend the deadline for earlier units.
 */
export async function getReturnEligibility(
  orderId: string,
  access: Access,
) {
  const order = await prisma.order.findFirst({
    where: {
      id: orderId,
      ...( "userId" in access
        ? { userId: access.userId }
        : {
            userId: null,
            guestAccessTokenHash: hashGuestOrderAccessToken(access.guestAccessToken),
            guestAccessTokenExpiresAt: { gt: new Date() },
            guestAccessTokenRevokedAt: null,
          }),
    },
    select: {
      id: true,
      orderNumber: true,
      createdAt: true,
      currency: true,
      items: {
        select: {
          id: true,
          productName: true,
          variantName: true,
          sku: true,
          quantity: true,
          unitPrice: true,
          totalPrice: true,
          packageItems: {
            select: {
              quantity: true,
              package: {
                select: {
                  status: true,
                  delivery: {
                    select: { status: true, deliveredAt: true },
                  },
                },
              },
            },
          },
          returnItems: {
            select: {
              quantity: true,
              acceptedQuantity: true,
              returnRequest: {
                select: { status: true },
              },
            },
          },
        },
      },
    },
  });

  if (!order) throw new AppError("Order not found", 404);

  const now = new Date();
  const items = order.items.map((item) => {
    const deliveredPackages = item.packageItems
      .filter((entry) =>
        entry.package.status === "DELIVERED" &&
        entry.package.delivery?.status === "DELIVERED" &&
        entry.package.delivery.deliveredAt !== null,
      )
      .map((entry) => ({
        quantity: entry.quantity,
        deliveredAt: entry.package.delivery!.deliveredAt!,
      }));

    const deliveredQuantity = deliveredPackages.reduce(
      (total, entry) => total + entry.quantity,
      0,
    );
    const earliestDeliveredAt = deliveredPackages.length
      ? new Date(Math.min(...deliveredPackages.map((entry) => entry.deliveredAt.getTime())))
      : null;
    const returnDeadline = earliestDeliveredAt
      ? addReturnWindow(earliestDeliveredAt)
      : null;

    const reservedQuantity = item.returnItems.reduce((total, returnItem) => {
      const status = returnItem.returnRequest.status;
      if (!ACTIVE_RETURN_STATUSES.includes(status as (typeof ACTIVE_RETURN_STATUSES)[number]) &&
          status !== "COMPLETED") return total;
      return total + (status === "INSPECTED" || status === "COMPLETED"
        ? returnItem.acceptedQuantity
        : returnItem.quantity);
    }, 0);

    const windowOpen = returnDeadline !== null && now <= returnDeadline;
    const eligibleQuantity = windowOpen
      ? Math.max(0, deliveredQuantity - reservedQuantity)
      : 0;

    return {
      orderItemId: item.id,
      productName: item.productName,
      variantName: item.variantName,
      sku: item.sku,
      orderedQuantity: item.quantity,
      deliveredQuantity,
      previouslyRequestedOrAcceptedQuantity: reservedQuantity,
      eligibleQuantity,
      deliveredAt: earliestDeliveredAt,
      returnDeadline,
      eligible: eligibleQuantity > 0,
      reason: deliveredQuantity === 0
        ? "This item has not been delivered"
        : !windowOpen
          ? "The seven-day return window has expired"
          : eligibleQuantity === 0
            ? "All delivered quantities are already included in return requests"
            : null,
    };
  });

  return {
    order: {
      id: order.id,
      orderNumber: order.orderNumber,
      createdAt: order.createdAt,
      currency: order.currency,
    },
    returnWindowDays: RETURN_WINDOW_DAYS,
    items,
  };
}
