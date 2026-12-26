import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import type { UpdateDeliveryTrackingInput } from "./delivery-tracking.validation";
import { hashGuestOrderAccessToken } from "../orders/guest-order-access";

type DeliveryTrackingActor = {
  staffAccountId: string;
  canManageAllDeliveries: boolean;
};

export async function updateDeliveryTracking(
  deliveryId: string,
  input: UpdateDeliveryTrackingInput,
  actor?: DeliveryTrackingActor,
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT id FROM deliveries WHERE id = ${deliveryId}::uuid FOR UPDATE
    `;

    const delivery = await tx.delivery.findUnique({
      where: { id: deliveryId },
      include: { package: true },
    });

    if (!delivery) throw new AppError("Delivery not found", 404);
    if (
      actor &&
      !actor.canManageAllDeliveries &&
      delivery.assignedStaffAccountId !== actor.staffAccountId
    ) {
      throw new AppError("Delivery not found", 404);
    }
    if (["CANCELLED", "DELIVERED", "RETURNED"].includes(delivery.status)) {
      throw new AppError("Tracking details cannot be changed for a closed delivery", 409);
    }
    if (delivery.channel === "EXTERNAL") {
      const activeShipment = await tx.courierShipment.findFirst({
        where: {
          deliveryId,
          status: { in: ["REQUESTED", "CREATING", "CREATED", "CREATION_UNKNOWN", "RECONCILING", "CANCEL_PENDING", "CANCEL_UNKNOWN"] },
        },
        select: { id: true },
      });
      if (activeShipment) {
        throw new AppError("Courier-managed tracking cannot be overwritten manually", 409);
      }
    }

    const nextChannel = input.channel ?? delivery.channel;
    if (nextChannel === "INTERNAL" && input.providerCode) {
      throw new AppError("Internal deliveries cannot use an external courier provider", 400);
    }
    if (input.providerCode) {
      const provider = await tx.courierProvider.findFirst({
        where: { code: input.providerCode, isActive: true },
        select: { code: true },
      });
      if (!provider) throw new AppError("Active courier provider not found", 404);
      if (nextChannel !== "EXTERNAL") {
        throw new AppError("Courier providers can only be assigned to external deliveries", 400);
      }
    }

    const pkg = await tx.package.update({
      where: { id: delivery.packageId },
      data: { trackingNumber: input.trackingNumber, trackingNumberSource: "MANUAL" },
    });

    const updatedDelivery = await tx.delivery.update({
      where: { id: delivery.id },
      data: {
        ...(input.provider !== undefined ? { provider: input.provider } : {}),
        ...(input.channel !== undefined ? { channel: input.channel } : {}),
        ...(input.providerCode !== undefined ? { providerCode: input.providerCode } : {}),
        ...(input.channel === "INTERNAL" ? { providerCode: null } : {}),
        ...(input.externalReference !== undefined
          ? { externalReference: input.externalReference, externalReferenceSource: "MANUAL" }
          : {}),
      },
    });

    return {
      package: { id: pkg.id, trackingNumber: pkg.trackingNumber },
      delivery: updatedDelivery,
    };
  });
}

async function findOrderDeliveryTracking(where: {
  id: string;
  userId?: string | null;
  guestAccessTokenHash?: string;
  guestAccessTokenExpiresAt?: { gt: Date };
  guestAccessTokenRevokedAt?: null;
}) {
  const order = await prisma.order.findFirst({
    where,
    select: {
      id: true,
      orderNumber: true,
      status: true,
      createdAt: true,
      payments: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          provider: true,
          status: true,
          amount: true,
          currency: true,
          createdAt: true,
          paidAt: true,
          failedAt: true,
          reconciliationAt: true,
          reconciledAt: true,
          reconciliationRequired: true,
        },
      },
      returnRequests: {
        orderBy: { requestedAt: "asc" },
        select: {
          id: true,
          status: true,
          requestedAt: true,
          reviewedAt: true,
          updatedAt: true,
        },
      },
      refunds: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          reference: true,
          status: true,
          amount: true,
          currency: true,
          createdAt: true,
          processedAt: true,
        },
      },
      fulfillment: {
        select: {
          status: true,
          packages: {
            orderBy: { createdAt: "asc" },
            select: {
              id: true,
              trackingNumber: true,
              trackingNumberSource: true,
              status: true,
              createdAt: true,
              delivery: {
                select: {
                  provider: true,
                  externalReference: true,
                  externalReferenceSource: true,
                  status: true,
                  shippedAt: true,
                  deliveredAt: true,
                  shipments: {
                    orderBy: { createdAt: "desc" },
                    select: {
                      id: true,
                      providerCode: true,
                      providerShipmentReference: true,
                      trackingNumber: true,
                      trackingNumberSource: true,
                      trackingUrl: true,
                      status: true,
                      lastKnownRawStatus: true,
                      createdAt: true,
                      updatedAt: true,
                    },
                  },
                  trackingEvents: {
                    orderBy: { occurredAt: "asc" },
                    select: {
                      id: true,
                      source: true,
                      rawStatus: true,
                      normalizedStatus: true,
                      occurredAt: true,
                      location: true,
                    },
                  },
                  attempts: {
                    orderBy: { attemptedAt: "desc" },
                    select: {
                      status: true,
                      attemptedAt: true,
                      notes: true,
                      location: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!order) throw new AppError("Order not found", 404);
  return order;
}

export function getCustomerOrderDeliveryTracking(
  orderId: string,
  userId: string,
) {
  return findOrderDeliveryTracking({ id: orderId, userId });
}

export function getGuestOrderDeliveryTracking(
  orderId: string,
  guestAccessToken: string,
) {
  return findOrderDeliveryTracking({
    id: orderId,
    guestAccessTokenHash: hashGuestOrderAccessToken(guestAccessToken),
    guestAccessTokenExpiresAt: { gt: new Date() },
    guestAccessTokenRevokedAt: null,
    userId: null,
  });
}
