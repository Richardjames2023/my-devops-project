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
    ...(includeInactive ? {} : { where: { isActive: true } }),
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
  const data: Prisma.CourierProviderUpdateInput = {};
  if (input.displayName !== undefined) data.displayName = input.displayName;
  if (input.isActive !== undefined) data.isActive = input.isActive;
  if (input.coverageAreas !== undefined) data.coverageAreas = input.coverageAreas;
  if (input.supportsWebhooks !== undefined) data.supportsWebhooks = input.supportsWebhooks;
  if (input.supportsLiveTrack !== undefined) data.supportsLiveTrack = input.supportsLiveTrack;

  try {
    return await prisma.courierProvider.update({ where: { code }, data });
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
  try {
    return await prisma.$transaction(async (tx) => {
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
          ...(input.externalEventId !== undefined ? { externalEventId: input.externalEventId } : {}),
          ...(input.deduplicationKey !== undefined ? { deduplicationKey: input.deduplicationKey } : {}),
          rawStatus: input.rawStatus,
          ...(input.normalizedStatus !== undefined ? { normalizedStatus: input.normalizedStatus } : {}),
          occurredAt: new Date(input.occurredAt),
          ...(input.location !== undefined ? { location: input.location as Prisma.InputJsonValue } : {}),
          ...(input.payload !== undefined ? { payload: input.payload as Prisma.InputJsonValue } : {}),
        },
      });
      return { event, duplicate: false };
    });
  } catch (error) {
    // Unique constraints are the final concurrency guard. Resolve a competing
    // insert as an idempotent duplicate instead of leaking Prisma P2002.
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") {
      throw error;
    }

    if (input.deduplicationKey) {
      const existing = await prisma.deliveryTrackingEvent.findUnique({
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
      const existing = await prisma.deliveryTrackingEvent.findFirst({
        where: {
          deliveryId,
          source: input.source,
          externalEventId: input.externalEventId,
        },
      });
      if (existing) return { event: existing, duplicate: true };
    }

    throw error;
  }
}
