import { createHash, randomBytes, randomUUID } from "node:crypto";
import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";

const TRACKING_SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const ACTIVE_DELIVERY_STATUSES = ["ASSIGNED", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY"] as const;

function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export async function createDeliveryTrackingSession(accountId: string, deliveryId: string) {
  const account = await prisma.deliveryAgentAccount.findUnique({
    where: { id: accountId },
    select: { status: true, emailVerifiedAt: true, sessionVersion: true, profile: { select: { id: true } } },
  });
  if (!account || account.status !== "ACTIVE" || !account.emailVerifiedAt || !account.profile) {
    throw new AppError("Delivery partner account is unavailable", 401);
  }

  const delivery = await prisma.delivery.findUnique({
    where: { id: deliveryId },
    select: { id: true, channel: true, status: true, assignedDeliveryAgentAccountId: true },
  });
  if (!delivery || delivery.assignedDeliveryAgentAccountId !== accountId) {
    throw new AppError("Delivery not found", 404);
  }
  if (delivery.channel !== "INTERNAL" || !ACTIVE_DELIVERY_STATUSES.includes(delivery.status as typeof ACTIVE_DELIVERY_STATUSES[number])) {
    throw new AppError("Tracking sessions are only available for active internal deliveries", 409);
  }

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + TRACKING_SESSION_TTL_MS);
  const session = await prisma.deliveryAgentTrackingSession.create({
    data: {
      id: randomUUID(),
      deliveryAgentAccountId: accountId,
      deliveryId,
      tokenHash: hashToken(token),
      sessionVersion: account.sessionVersion,
      expiresAt,
    },
    select: { id: true, deliveryId: true, expiresAt: true },
  });

  // The opaque credential is returned exactly once; only its SHA-256 hash is persisted.
  return { ...session, token };
}

export async function revokeDeliveryTrackingSession(accountId: string, sessionId: string): Promise<void> {
  const result = await prisma.deliveryAgentTrackingSession.updateMany({
    where: { id: sessionId, deliveryAgentAccountId: accountId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (result.count === 0) {
    const exists = await prisma.deliveryAgentTrackingSession.findFirst({
      where: { id: sessionId, deliveryAgentAccountId: accountId },
      select: { id: true },
    });
    if (!exists) throw new AppError("Tracking session not found", 404);
  }
}

export async function revokeAllDeliveryTrackingSessions(accountId: string): Promise<void> {
  await prisma.deliveryAgentTrackingSession.updateMany({
    where: { deliveryAgentAccountId: accountId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function authenticateDeliveryTrackingToken(token: string, deliveryId: string) {
  const session = await prisma.deliveryAgentTrackingSession.findUnique({
    where: { tokenHash: hashToken(token) },
    select: {
      id: true, deliveryAgentAccountId: true, deliveryId: true, sessionVersion: true,
      expiresAt: true, revokedAt: true,
      account: { select: { status: true, emailVerifiedAt: true, sessionVersion: true, profile: { select: { id: true } } } },
      delivery: { select: { channel: true, status: true, assignedDeliveryAgentAccountId: true } },
    },
  });

  if (!session || session.revokedAt || session.expiresAt <= new Date() ||
      session.deliveryId !== deliveryId ||
      session.account.status !== "ACTIVE" || !session.account.emailVerifiedAt ||
      !session.account.profile || session.account.sessionVersion !== session.sessionVersion ||
      session.delivery.channel !== "INTERNAL" ||
      session.delivery.assignedDeliveryAgentAccountId !== session.deliveryAgentAccountId ||
      !ACTIVE_DELIVERY_STATUSES.includes(session.delivery.status as typeof ACTIVE_DELIVERY_STATUSES[number])) {
    throw new AppError("Invalid, expired, or revoked delivery tracking credential", 401);
  }

  return { id: session.id, accountId: session.deliveryAgentAccountId, sessionVersion: session.sessionVersion };
}

export async function touchDeliveryTrackingSession(sessionId: string): Promise<void> {
  await prisma.deliveryAgentTrackingSession.updateMany({
    where: { id: sessionId, revokedAt: null, expiresAt: { gt: new Date() } },
    data: { lastUsedAt: new Date() },
  });
}
