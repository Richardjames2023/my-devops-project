import { Prisma } from "@prisma/client";
import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import type {
  CreateCourierProviderInput,
  UpdateCourierProviderInput,
  RecordTrackingEventInput,
} from "./hybrid-delivery.validation";

export function listCourierProviders(includeInactive = false) {
  return prisma.courierProvider.findMany({
    where: includeInactive ? undefined : { isActive: true },
    orderBy: [{ isActive: "desc" }, { displayName: "asc" }],
  });
}

export async function createCourierProvider(input: CreateCourierProviderInput) {
  try {
    return await prisma.courierProvider.create({ data: input });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AppError("A courier provider with this code already exists", 409);
    }
    throw error;
  }
}

export async function updateCourierProvider(code: string, input: UpdateCourierProviderInput) {
  try {
    return await prisma.courierProvider.update({ where: { code }, data: input });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      throw new AppError("Courier provider not found", 404);
    }
    throw error;
  }
}

export async function listDeliveryTrackingEvents(deliveryId: string) {
  const delivery = await prisma.delivery.findUnique({
    where: { id: deliveryId },
    select: { id: true },
  });
  if (!delivery) throw new AppError("Delivery not found", 404);
  return prisma.deliveryTrackingEvent.findMany({
    where: { deliveryId },
    orderBy: [{ occurredAt: "desc" }, { receivedAt: "desc" }],
  });
}

export async function recordDeliveryTrackingEvent(
  deliveryId: string,
  input: RecordTrackingEventInput,
) {
  return prisma.$transaction(async (tx) => {
    const delivery = await tx.delivery.findUnique({
      where: { id: deliveryId },
      select: { id: true, channel: true, status: true },
    });
    if (!delivery) throw new AppError("Delivery not found", 404);

    if (input.source === "COURIER_WEBHOOK" && delivery.channel !== "EXTERNAL") {
      throw new AppError("Courier webhook events can only be recorded for external deliveries", 409);
    }
    if (input.source === "INTERNAL_AGENT" && delivery.channel !== "INTERNAL") {
      throw new AppError("Agent location/events can only be recorded for internal deliveries", 409);
    }

    if (input.deduplicationKey) {
      const existing = await tx.deliveryTrackingEvent.findUnique({
        where: { deduplicationKey: input.deduplicationKey },
      });
      if (existing) {
        if (existing.deliveryId !== deliveryId) {
          throw new AppError("Tracking event deduplication key has already been used", 409);
        }
        return { event: existing, duplicate: true };
      }
    }

    if (input.externalEventId) {
      const existing = await tx.deliveryTrackingEvent.findFirst({
        where: {
          deliveryId,
          source: input.source,
          externalEventId: input.externalEventId,
        },
      });
      if (existing) return { event: existing, duplicate: true };
    }

    const event = await tx.deliveryTrackingEvent.create({
      data: {
        deliveryId,
        source: input.source,
        externalEventId: input.externalEventId,
        deduplicationKey: input.deduplicationKey,
        rawStatus: input.rawStatus,
        normalizedStatus: input.normalizedStatus,
        occurredAt: new Date(input.occurredAt),
        location: input.location as Prisma.InputJsonValue | undefined,
        payload: input.payload as Prisma.InputJsonValue | undefined,
      },
    });
    return { event, duplicate: false };
  });
}
