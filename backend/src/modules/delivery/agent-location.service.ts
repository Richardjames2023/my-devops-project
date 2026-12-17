import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import type { AgentLocationUpdateInput } from "./agent-location.validation";

const MAX_CLOCK_SKEW_MS = 2 * 60 * 1000;
const MAX_LOCATION_AGE_MS = 10 * 60 * 1000;

export async function recordAgentDeliveryLocation(
  deliveryId: string,
  deliveryAgentAccountId: string,
  input: AgentLocationUpdateInput,
  trackingSessionId?: string,
) {
  const occurredAt = new Date(input.recordedAt);
  const now = Date.now();

  if (occurredAt.getTime() > now + MAX_CLOCK_SKEW_MS) {
    throw new AppError("Location timestamp is in the future", 400);
  }
  if (now - occurredAt.getTime() > MAX_LOCATION_AGE_MS) {
    throw new AppError("Location update is too old to be accepted", 400);
  }

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM deliveries WHERE id = ${deliveryId}::uuid FOR UPDATE`,
    );

    const delivery = await tx.delivery.findUnique({
      where: { id: deliveryId },
      select: {
        id: true,
        channel: true,
        status: true,
        assignedDeliveryAgentAccountId: true,
      },
    });

    if (!delivery || delivery.assignedDeliveryAgentAccountId !== deliveryAgentAccountId) {
      throw new AppError("Delivery not found", 404);
    }
    if (delivery.channel !== "INTERNAL") {
      throw new AppError("Live agent GPS is only available for internal deliveries", 409);
    }
    if (!["ASSIGNED", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY"].includes(delivery.status)) {
      throw new AppError("GPS tracking is only accepted during an active delivery", 409);
    }

    if (trackingSessionId) {
      await tx.$queryRaw(Prisma.sql`SELECT id FROM delivery_agent_tracking_sessions WHERE id = ${trackingSessionId}::uuid FOR UPDATE`);
      const trackingSession = await tx.deliveryAgentTrackingSession.findUnique({
        where: { id: trackingSessionId },
        select: { deliveryAgentAccountId: true, deliveryId: true, sessionVersion: true, expiresAt: true, revokedAt: true,
          account: { select: { status: true, emailVerifiedAt: true, sessionVersion: true, profile: { select: { id: true } } } },
        },
      });
      if (!trackingSession || trackingSession.revokedAt || trackingSession.expiresAt <= new Date() ||
          trackingSession.deliveryId !== deliveryId || trackingSession.deliveryAgentAccountId !== deliveryAgentAccountId ||
          trackingSession.account.status !== "ACTIVE" || !trackingSession.account.emailVerifiedAt ||
          !trackingSession.account.profile || trackingSession.account.sessionVersion !== trackingSession.sessionVersion) {
        throw new AppError("Delivery tracking session is no longer valid", 401);
      }
    }

    const digest = createHash("sha256")
      .update([
        deliveryId,
        deliveryAgentAccountId,
        occurredAt.toISOString(),
        input.latitude.toFixed(6),
        input.longitude.toFixed(6),
      ].join(":"))
      .digest("hex");
    const deduplicationKey = `agent-gps:${digest}`;

    const result = await tx.deliveryTrackingEvent.createMany({
      data: [{
        deliveryId,
        source: "INTERNAL_AGENT",
        externalEventId: digest,
        deduplicationKey,
        rawStatus: "LOCATION_UPDATE",
        occurredAt,
        location: {
          latitude: input.latitude,
          longitude: input.longitude,
          accuracyM: input.accuracyM,
          ...(input.heading !== undefined ? { heading: input.heading } : {}),
          ...(input.speedMps !== undefined ? { speedMps: input.speedMps } : {}),
        },
        payload: {
          deliveryAgentAccountId,
          receivedAt: new Date().toISOString(),
        },
      }],
      skipDuplicates: true,
    });

    if (trackingSessionId) {
      await tx.deliveryAgentTrackingSession.update({ where: { id: trackingSessionId }, data: { lastUsedAt: new Date() } });
    }

    const event = await tx.deliveryTrackingEvent.findUnique({
      where: { deduplicationKey },
      select: { id: true, deliveryId: true, occurredAt: true, location: true },
    });
    if (!event) throw new AppError("Unable to persist delivery location", 500);

    return { event, duplicate: result.count === 0 };
  });
}
