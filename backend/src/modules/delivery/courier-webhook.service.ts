import { Prisma } from "@prisma/client";
import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import { completeDelivery } from "./delivery-completion.service";
import { publishNotificationEvent } from "../notifications/notification-outbox.publisher";
import type { CourierWebhookEvent, NormalizedCourierStatus } from "./courier-adapter";

const transitions: Record<string, string[]> = {
  PENDING: ["ASSIGNED", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY", "CANCELLED"],
  ASSIGNED: ["PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY", "CANCELLED"],
  PICKED_UP: ["IN_TRANSIT", "OUT_FOR_DELIVERY", "FAILED", "CANCELLED", "RETURNED"],
  IN_TRANSIT: ["OUT_FOR_DELIVERY", "FAILED", "CANCELLED", "RETURNED"],
  OUT_FOR_DELIVERY: ["DELIVERED", "FAILED", "CANCELLED", "RETURNED"],
  FAILED: ["IN_TRANSIT", "OUT_FOR_DELIVERY", "CANCELLED", "RETURNED"],
  DELIVERED: [],
  CANCELLED: [],
  RETURNED: [],
};

export async function processCourierWebhook(
  providerCode: string,
  event: CourierWebhookEvent,
  normalizedStatus: NormalizedCourierStatus | undefined,
  source: "COURIER_WEBHOOK" | "COURIER_API" = "COURIER_WEBHOOK",
) {
  if (!event.trackingNumber && !event.shipmentReference) {
    throw new AppError("Courier event must include a tracking number or shipment reference", 400);
  }
  const matches = await prisma.delivery.findMany({
    where: {
      channel: "EXTERNAL",
      providerCode,
      OR: [
        ...(event.trackingNumber ? [
          { externalReference: event.trackingNumber },
          { package: { is: { trackingNumber: event.trackingNumber } } },
          { shipments: { some: { trackingNumber: event.trackingNumber } } },
          { shipments: { some: { providerShipmentReference: event.trackingNumber } } },
        ] : []),
        ...(event.shipmentReference ? [
          { externalReference: event.shipmentReference },
          { shipments: { some: { providerShipmentReference: event.shipmentReference } } },
        ] : []),
      ],
    },
    select: { id: true },
    take: 2,
  });
  if (matches.length === 0) throw new AppError("Courier tracking reference was not found", 404);
  if (matches.length > 1) throw new AppError("Courier tracking reference is ambiguous", 409);
  const delivery = matches[0];
  if (!delivery) throw new AppError("Courier tracking reference was not found", 404);

  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT id FROM deliveries WHERE id = ${delivery.id}::uuid FOR UPDATE`);
      const current = await tx.delivery.findUnique({
        where: { id: delivery.id },
        include: { package: true },
      });
      if (!current || current.channel !== "EXTERNAL" || current.providerCode !== providerCode) {
        throw new AppError("Courier delivery is no longer available", 404);
      }

      const existing = await tx.deliveryTrackingEvent.findFirst({
        where: { deliveryId: current.id, source, externalEventId: event.eventId },
      });
      if (existing) return { duplicate: true, event: existing, deliveryStatus: current.status };

      const trackingEvent = await tx.deliveryTrackingEvent.create({
        data: {
          deliveryId: current.id,
          source,
          externalEventId: event.eventId,
          rawStatus: event.status,
          ...(normalizedStatus ? { normalizedStatus } : {}),
          occurredAt: event.occurredAt ? new Date(event.occurredAt) : new Date(),
          ...(event.location ? { location: event.location as Prisma.InputJsonValue } : {}),
          payload: {
          ...(event.trackingNumber ? { trackingNumber: event.trackingNumber } : {}),
          ...(event.shipmentReference ? { shipmentReference: event.shipmentReference } : {}),
          metadata: event.metadata ?? {},
        } as Prisma.InputJsonValue,
        },
      });

      const matchingShipment = await tx.courierShipment.findFirst({
        where: {
          deliveryId: current.id,
          providerCode,
          OR: [
            ...(event.trackingNumber ? [
              { trackingNumber: event.trackingNumber },
              { providerShipmentReference: event.trackingNumber },
            ] : []),
            ...(event.shipmentReference ? [{ providerShipmentReference: event.shipmentReference }] : []),
          ],
        },
      });
      if (matchingShipment) {
        await tx.courierShipment.update({
          where: { id: matchingShipment.id },
          data: {
            lastKnownRawStatus: event.status,
            ...(normalizedStatus === "CANCELLED" && !["DELIVERED", "RETURNED"].includes(current.status)
              ? { status: "CANCELLED" }
              : {}),
            ...(["CANCEL_PENDING", "CANCEL_UNKNOWN"].includes(matchingShipment.status) &&
                !["DELIVERED", "CANCELLED", "RETURNED"].includes(current.status) &&
                normalizedStatus !== undefined &&
                ["PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY", "FAILED"].includes(normalizedStatus)
              ? { status: "CREATED" }
              : {}),
            ...(event.trackingNumber && !matchingShipment.trackingNumber
              ? {
                  trackingNumber: event.trackingNumber,
                  trackingNumberSource: source === "COURIER_API" ? "COURIER_API" : "COURIER_WEBHOOK",
                }
              : {}),
          },
        });
        // Preserve an existing manual package number; otherwise record the
        // courier-supplied number with explicit webhook provenance.
        if (event.trackingNumber && !current.package.trackingNumber) {
          const duplicatePackageNumber = await tx.package.findFirst({
            where: { trackingNumber: event.trackingNumber, id: { not: current.packageId } },
            select: { id: true },
          });
          if (!duplicatePackageNumber) {
            await tx.package.update({
              where: { id: current.packageId },
              data: {
                trackingNumber: event.trackingNumber,
                trackingNumberSource: source === "COURIER_API" ? "COURIER_API" : "COURIER_WEBHOOK",
              },
            });
          }
        }
      }

      if (!normalizedStatus) {
        return { duplicate: false, event: trackingEvent, deliveryStatus: current.status, statusApplied: false };
      }

      if (current.status === "DELIVERED" || current.status === "CANCELLED" || current.status === "RETURNED") {
        return { duplicate: false, event: trackingEvent, deliveryStatus: current.status, statusApplied: false };
      }

      const nextStatus = normalizedStatus;
      const allowed = transitions[current.status] ?? [];
      if (!allowed.includes(nextStatus)) {
        return { duplicate: false, event: trackingEvent, deliveryStatus: current.status, statusApplied: false };
      }

      if (nextStatus === "DELIVERED") {
        // The existing completion service owns package, fulfillment, order,
        // warranty and notification synchronization.
        await completeDelivery(tx, current.id, event.occurredAt ? new Date(event.occurredAt) : new Date());
      } else {
        await tx.delivery.update({
          where: { id: current.id },
          data: {
            status: nextStatus,
            ...(["PICKED_UP", "IN_TRANSIT"].includes(nextStatus) && !current.shippedAt
              ? { shippedAt: event.occurredAt ? new Date(event.occurredAt) : new Date() }
              : {}),
          },
        });
        if (["PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY"].includes(nextStatus)) {
          await publishNotificationEvent(tx, {
            eventType: "delivery.progress",
            aggregateType: "DELIVERY",
            aggregateId: current.id,
            deduplicationKey: source + ":" + event.eventId,
            payload: {
              deliveryId: current.id,
              previousStatus: current.status,
              status: nextStatus,
            },
          });
        }
        if (["PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY"].includes(nextStatus)) {
          await tx.package.update({
            where: { id: current.packageId },
            data: { status: "IN_TRANSIT" },
          });
        } else if (nextStatus === "RETURNED") {
          await tx.package.update({
            where: { id: current.packageId },
            data: { status: "RETURNED" },
          });
        }
      }

      return { duplicate: false, event: trackingEvent, deliveryStatus: nextStatus, statusApplied: true };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const duplicate = await prisma.deliveryTrackingEvent.findFirst({
        where: { deliveryId: delivery.id, source, externalEventId: event.eventId },
      });
      if (duplicate) return { duplicate: true, event: duplicate };
    }
    throw error;
  }
}
