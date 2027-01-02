import crypto from "node:crypto";
import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import { generateAccessToken } from "../../common/utils/jwt";
import { generateRefreshToken, hashRefreshToken } from "../../common/utils/refreshToken";
import { verifyPassword } from "../../common/utils/password";
import { REFRESH_TOKEN_EXPIRES_IN_DAYS } from "../../config/auth";

function expiresAtFromNow(): Date {
  const date = new Date();
  date.setDate(date.getDate() + REFRESH_TOKEN_EXPIRES_IN_DAYS);
  return date;
}
function tokens(accountId: string, sessionVersion: number) {
  const refreshToken = generateRefreshToken();
  return {
    accessToken: generateAccessToken({
      sub: accountId, identityType: "DELIVERY_AGENT", sessionVersion,
      roles: ["DELIVERY_AGENT"], permissions: [],
    }),
    refreshToken,
    tokenHash: hashRefreshToken(refreshToken),
    expiresAt: expiresAtFromNow(),
  };
}
const safeAccountSelect = {
  id: true, email: true, firstName: true, lastName: true, phone: true,
  status: true, emailVerifiedAt: true,
  profile: {
    select: {
      id: true, agentCode: true, phone: true, photoUrl: true,
      emergencyContactName: true, emergencyContactPhone: true,
      emergencyContactRelationship: true, availabilityStatus: true,
    },
  },
} as const;

export async function loginDeliveryAgent(input: { email: string; password: string }) {
  const email = input.email.trim().toLowerCase();
  const account = await prisma.deliveryAgentAccount.findUnique({
    where: { email }, select: { id: true, email: true, firstName: true, lastName: true, phone: true, passwordHash: true, status: true, emailVerifiedAt: true, sessionVersion: true, profile: { select: { id: true } } },
  });
  if (!account?.passwordHash || !(await verifyPassword(input.password, account.passwordHash))) {
    throw new AppError("Invalid email or password", 401);
  }
  if (account.status !== "ACTIVE" || !account.emailVerifiedAt || !account.profile) {
    throw new AppError("Your delivery partner account is not active or verified", 403);
  }
  const session = tokens(account.id, account.sessionVersion);
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM delivery_agent_accounts WHERE id = ${account.id}::uuid FOR UPDATE`;
    const current = await tx.deliveryAgentAccount.findUnique({
      where: { id: account.id }, select: { status: true, sessionVersion: true, emailVerifiedAt: true },
    });
    if (!current || current.status !== "ACTIVE" || !current.emailVerifiedAt ||
        current.sessionVersion !== account.sessionVersion) {
      throw new AppError("Account security state changed. Please sign in again.", 401);
    }
    await tx.deliveryAgentRefreshToken.create({
      data: {
        deliveryAgentAccountId: account.id, familyId: crypto.randomUUID(),
        tokenHash: session.tokenHash, expiresAt: session.expiresAt,
      },
    });
  });
  const safeAccount = await prisma.deliveryAgentAccount.findUniqueOrThrow({
    where: { id: account.id }, select: safeAccountSelect,
  });
  return { accessToken: session.accessToken, refreshToken: session.refreshToken, account: safeAccount };
}

export async function refreshDeliveryAgentAccessToken(refreshToken: string) {
  const stored = await prisma.deliveryAgentRefreshToken.findUnique({
    where: { tokenHash: hashRefreshToken(refreshToken) },
  });
  if (!stored) throw new AppError("Invalid or expired delivery partner refresh token", 401);
  if (stored.revokedAt) {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${stored.familyId}::text, 0))`;
      await tx.deliveryAgentRefreshToken.updateMany({
        where: { deliveryAgentAccountId: stored.deliveryAgentAccountId, familyId: stored.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });
    throw new AppError("Refresh token reuse detected; session revoked", 401);
  }
  if (stored.expiresAt <= new Date()) throw new AppError("Invalid or expired delivery partner refresh token", 401);
  const account = await prisma.deliveryAgentAccount.findUnique({
    where: { id: stored.deliveryAgentAccountId },
    select: { id: true, status: true, sessionVersion: true, emailVerifiedAt: true, profile: { select: { id: true } } },
  });
  if (!account || account.status !== "ACTIVE" || !account.emailVerifiedAt || !account.profile) {
    throw new AppError("Delivery partner account is inactive or unavailable", 401);
  }
  const session = tokens(account.id, account.sessionVersion);
  const rotated = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${stored.familyId}::text, 0))`;
    const claimed = await tx.deliveryAgentRefreshToken.updateMany({
      where: { id: stored.id, revokedAt: null, expiresAt: { gt: new Date() } },
      data: { revokedAt: new Date() },
    });
    if (claimed.count !== 1) {
      await tx.deliveryAgentRefreshToken.updateMany({
        where: { deliveryAgentAccountId: stored.deliveryAgentAccountId, familyId: stored.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return false;
    }
    await tx.deliveryAgentRefreshToken.create({
      data: {
        deliveryAgentAccountId: account.id, familyId: stored.familyId,
        tokenHash: session.tokenHash, expiresAt: session.expiresAt,
      },
    });
    return true;
  });
  if (!rotated) throw new AppError("Refresh token reuse detected; session revoked", 401);
  return { accessToken: session.accessToken, refreshToken: session.refreshToken };
}

export async function revokeDeliveryAgentRefreshToken(refreshToken: string): Promise<void> {
  const stored = await prisma.deliveryAgentRefreshToken.findUnique({
    where: { tokenHash: hashRefreshToken(refreshToken) },
    select: { deliveryAgentAccountId: true, familyId: true },
  });
  if (!stored) return;
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${stored.familyId}::text, 0))`;
    await tx.deliveryAgentRefreshToken.updateMany({
      where: { deliveryAgentAccountId: stored.deliveryAgentAccountId, familyId: stored.familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await tx.deliveryAgentTrackingSession.updateMany({
      where: { deliveryAgentAccountId: stored.deliveryAgentAccountId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  });
}

export async function getDeliveryAgentAuthProfile(accountId: string) {
  const account = await prisma.deliveryAgentAccount.findUnique({
    where: { id: accountId }, select: safeAccountSelect,
  });
  if (!account || account.status !== "ACTIVE" || !account.emailVerifiedAt || !account.profile) {
    throw new AppError("Delivery partner account is unavailable", 401);
  }
  return account;
}
