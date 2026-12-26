import { Prisma } from "@prisma/client";
import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import { encryptCourierCredentials } from "./courier-credential-encryption";
import type {
  CreateCourierProviderInput,
  UpdateCourierProviderInput,
  RecordTrackingEventInput,
  AgentLocationUpdateInput,
} from "./hybrid-delivery.validation";

export function listCourierProviders(includeInactive = false) {
  return prisma.courierProvider.findMany({
    ...(includeInactive ? {} : { where: { isActive: true } }),
    orderBy: [{ isActive: "desc" }, { displayName: "asc" }],
  });
}

export async function createCourierProvider(input: CreateCourierProviderInput) {
  try {
    const { configuration, ...providerData } = input;
    return await prisma.courierProvider.create({
      data: {
        ...providerData,
        ...(configuration ? { configuration: configuration as Prisma.InputJsonValue } : {}),
      },
    });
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
  if (input.configuration !== undefined) data.configuration = input.configuration as Prisma.InputJsonValue;

  try {
    return await prisma.courierProvider.update({ where: { code }, data });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      throw new AppError("Courier provider not found", 404);
    }
    throw error;
  }
}

export async function recordAssignedAgentLocation(
  deliveryId: string,
  deliveryAgentAccountId: string,
  input: AgentLocationUpdateInput,
) {
  return prisma.$transaction(async (tx) => {
    // Lock the assignment while validating and recording the location so a
    // concurrent reassignment cannot attribute a GPS fix to the wrong agent.
    await tx.$queryRaw`SELECT id FROM deliveries WHERE id = ${deliveryId}::uuid FOR UPDATE`;

    const delivery = await tx.delivery.findUnique({
      where: { id: deliveryId },
      select: { id: true, channel: true, status: true, assignedDeliveryAgentAccountId: true },
    });
    if (!delivery || delivery.assignedDeliveryAgentAccountId !== deliveryAgentAccountId) {
      throw new AppError("Delivery not found", 404);
    }
    if (delivery.channel !== "INTERNAL") {
      throw new AppError("Live agent location is only available for internal deliveries", 409);
    }
    if (!["ASSIGNED", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY"].includes(delivery.status)) {
      throw new AppError("Location cannot be recorded for an inactive delivery", 409);
    }

    const existing = await tx.deliveryTrackingEvent.findUnique({
      where: { deduplicationKey: input.deduplicationKey },
    });
    if (existing) {
      if (existing.deliveryId !== deliveryId || existing.source !== "INTERNAL_AGENT") {
        throw new AppError("Tracking event deduplication key has already been used", 409);
      }
      return { event: existing, duplicate: true };
    }

    const event = await tx.deliveryTrackingEvent.create({
      data: {
        deliveryId,
        source: "INTERNAL_AGENT",
        deduplicationKey: input.deduplicationKey,
        rawStatus: "LOCATION_UPDATE",
        occurredAt: new Date(input.occurredAt),
        location: {
          latitude: input.latitude,
          longitude: input.longitude,
          ...(input.accuracyMeters !== undefined ? { accuracyMeters: input.accuracyMeters } : {}),
        },
      },
    });
    return { event, duplicate: false };
  });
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


export async function saveCourierProviderCredentials(
  providerCode: string,
  credentials: Record<string, string>,
) {
  const provider = await prisma.courierProvider.findUnique({
    where: { code: providerCode },
    select: { code: true },
  });
  if (!provider) throw new AppError("Courier provider not found", 404);

  let encryptedCredentials: ReturnType<typeof encryptCourierCredentials>;
  try {
    encryptedCredentials = encryptCourierCredentials(credentials);
  } catch {
    throw new AppError("Courier credential encryption is not configured correctly", 503);
  }

  const saved = await prisma.courierProviderCredential.upsert({
    where: { providerCode },
    create: { providerCode, encryptedCredentials: encryptedCredentials as unknown as Prisma.InputJsonValue },
    update: { encryptedCredentials: encryptedCredentials as unknown as Prisma.InputJsonValue },
    select: { providerCode: true, updatedAt: true },
  });
  return { ...saved, isConfigured: true };
}

export async function getCourierProviderCredentialStatus(providerCode: string) {
  const provider = await prisma.courierProvider.findUnique({
    where: { code: providerCode },
    select: { code: true },
  });
  if (!provider) throw new AppError("Courier provider not found", 404);

  const credential = await prisma.courierProviderCredential.findUnique({
    where: { providerCode },
    select: { updatedAt: true },
  });
  return {
    providerCode,
    isConfigured: Boolean(credential),
    updatedAt: credential?.updatedAt ?? null,
  };
}
