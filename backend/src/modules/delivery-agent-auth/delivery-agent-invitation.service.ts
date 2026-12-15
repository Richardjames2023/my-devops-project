import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import { hashPassword } from "../../common/utils/password";
import { hashRefreshToken } from "../../common/utils/refreshToken";
import { createAuditLog } from "../../common/utils/audit-log";
import { env } from "../../config/env";
import { isValidStaffInvitationAcceptanceUrl } from "../../config/url-validation";
import { encryptInvitationSecret, getInvitationEncryptionKeyring } from "../staff/staff-invitation-encryption";

const normalizeEmail = (value: string) => value.trim().toLowerCase();

async function assertDeliveryAgentManager(tx: Prisma.TransactionClient, actorId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM staff_accounts WHERE id = ${actorId}::uuid FOR UPDATE`;
  const actor = await tx.staffAccount.findUnique({
    where: { id: actorId },
    select: {
      status: true,
      roles: { select: { role: { select: { name: true, permissions: { select: { permission: { select: { name: true } } } } } } } },
    },
  });
  const roles = actor?.roles.map(({ role }) => role.name) ?? [];
  const permissions = actor?.roles.flatMap(({ role }) => role.permissions.map(({ permission }) => permission.name)) ?? [];
  if (!actor || actor.status !== "ACTIVE" || roles.includes("DELIVERY_AGENT") ||
      (!roles.includes("BUSINESS_OWNER") && !permissions.includes("orders.manage"))) {
    throw new AppError("An active delivery operations manager is required", 403);
  }
}

async function expiry(tx: Prisma.TransactionClient): Promise<Date> {
  const [row] = await tx.$queryRaw<Array<{ expiresAt: Date }>>`
    SELECT NOW() + (${env.STAFF_INVITATION_TTL_HOURS} * INTERVAL '1 hour') AS "expiresAt"
  `;
  if (!row?.expiresAt) throw new Error("Could not calculate delivery partner invitation expiry");
  return row.expiresAt;
}
function acceptanceUrl(token: string): string {
  if (!env.APP_BASE_URL) throw new AppError("Application base URL is not configured", 503);
  const url = new URL("/delivery-agent/accept-invitation", env.APP_BASE_URL);
  if (!isValidStaffInvitationAcceptanceUrl(url.toString(), env.NODE_ENV)) {
    throw new AppError("Delivery partner invitation URL is invalid", 503);
  }
  url.hash = new URLSearchParams({ token }).toString();
  return url.toString();
}
async function queueInvitationEmail(
  tx: Prisma.TransactionClient,
  invitation: { id: string; email: string; token: string; tokenHash: string },
) {
  if (!env.STAFF_INVITATION_ENCRYPTION_KEY && !env.STAFF_INVITATION_ENCRYPTION_KEYRING) {
    throw new AppError("Invitation email encryption is not configured", 503);
  }
  const keys = getInvitationEncryptionKeyring(
    env.STAFF_INVITATION_ENCRYPTION_KEY,
    env.STAFF_INVITATION_ENCRYPTION_KEYRING,
    env.STAFF_INVITATION_ENCRYPTION_ACTIVE_KEY_ID,
  );
  const envelope = encryptInvitationSecret(invitation.token, keys);
  const templateData: Prisma.InputJsonObject = {
    invitationId: invitation.id,
    encryptedToken: {
      version: envelope.version, algorithm: envelope.algorithm, keyId: envelope.keyId,
      nonce: envelope.nonce, authTag: envelope.authTag, ciphertext: envelope.ciphertext,
    },
  };
  return tx.notificationEmailDelivery.create({
    data: {
      recipientEmail: invitation.email,
      templateKey: "delivery-agent.invitation",
      templateData,
      eventRecipientKey: `delivery-agent-invitation:${invitation.id}:${invitation.tokenHash}`,
      status: "QUEUED",
      nextAttemptAt: new Date(),
    },
    select: { id: true, status: true },
  });
}
async function suppressInvitationEmail(tx: Prisma.TransactionClient, id: string) {
  await tx.notificationEmailDelivery.updateMany({
    where: {
      templateKey: "delivery-agent.invitation",
      eventRecipientKey: { startsWith: `delivery-agent-invitation:${id}:` },
      status: { in: ["QUEUED", "RETRYING", "PROCESSING"] },
    },
    data: {
      status: "SUPPRESSED", suppressedAt: new Date(), lockedAt: null, lockedBy: null,
      lastError: "Delivery partner invitation was rotated or revoked",
    },
  });
}
export async function createDeliveryAgentInvitation(
  actorId: string,
  input: { email: string; firstName: string; lastName: string },
) {
  const email = normalizeEmail(input.email);
  const token = crypto.randomBytes(32).toString("hex");
  return prisma.$transaction(async (tx) => {
    await assertDeliveryAgentManager(tx, actorId);
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${email}, 0))`;
    const existing = await tx.deliveryAgentAccount.findUnique({ where: { email }, select: { id: true } });
    if (existing) throw new AppError("A delivery partner account already exists for this email", 409);
    const pending = await tx.deliveryAgentInvitation.findFirst({
      where: { email, status: "PENDING", expiresAt: { gt: new Date() } }, select: { id: true },
    });
    if (pending) throw new AppError("A pending delivery partner invitation already exists", 409);
    const created = await tx.deliveryAgentInvitation.create({
      data: {
        email, firstName: input.firstName.trim(), lastName: input.lastName.trim(),
        tokenHash: hashRefreshToken(token), expiresAt: await expiry(tx), createdByStaffAccountId: actorId,
      },
    });
    const delivery = await queueInvitationEmail(tx, {
      id: created.id, email, token, tokenHash: hashRefreshToken(token),
    });
    await createAuditLog(tx, {
      staffAccountId: actorId,
      action: "DELIVERY_AGENT_INVITATION_CREATED",
      entity: "DeliveryAgentInvitation",
      entityId: created.id,
      newValues: { email, expiresAt: created.expiresAt.toISOString() },
    });
    return {
      invitation: {
        id: created.id, email: created.email, firstName: created.firstName, lastName: created.lastName,
        status: created.status, expiresAt: created.expiresAt, createdAt: created.createdAt,
      },
      delivery,
    };
  });
}
export async function listDeliveryAgentInvitations() {
  await prisma.deliveryAgentInvitation.updateMany({
    where: { status: "PENDING", expiresAt: { lte: new Date() } }, data: { status: "EXPIRED" },
  });
  return prisma.deliveryAgentInvitation.findMany({
    select: {
      id: true, email: true, firstName: true, lastName: true, status: true,
      expiresAt: true, acceptedAt: true, revokedAt: true, createdAt: true,
      createdBy: { select: { id: true, firstName: true, lastName: true, email: true } },
    },
    orderBy: { createdAt: "desc" },
  });
}
export async function revokeDeliveryAgentInvitation(actorId: string, id: string) {
  await prisma.$transaction(async (tx) => {
    await assertDeliveryAgentManager(tx, actorId);
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM delivery_agent_invitations WHERE id = ${id}::uuid FOR UPDATE
    `;
    if (!rows.length) throw new AppError("Delivery partner invitation not found", 404);
    const updated = await tx.deliveryAgentInvitation.updateMany({
      where: { id, status: "PENDING" }, data: { status: "REVOKED", revokedAt: new Date() },
    });
    if (!updated.count) throw new AppError("Only pending delivery partner invitations can be revoked", 409);
    await suppressInvitationEmail(tx, id);
    await createAuditLog(tx, {
      staffAccountId: actorId,
      action: "DELIVERY_AGENT_INVITATION_REVOKED",
      entity: "DeliveryAgentInvitation",
      entityId: id,
    });
  });
}
export async function exchangeDeliveryAgentInvitation(token: string) {
  const tokenHash = hashRefreshToken(token);
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ id: string; email: string; firstName: string; lastName: string; expiresAt: Date }>>`
      SELECT id, email, "firstName", "lastName", "expiresAt"
      FROM delivery_agent_invitations
      WHERE "tokenHash" = ${tokenHash} AND status = 'PENDING' AND "expiresAt" > NOW()
      FOR UPDATE
    `;
    const invitation = rows[0];
    if (!invitation) throw new AppError("This delivery partner invitation is invalid or expired", 400);
    return {
      expiresAt: invitation.expiresAt,
      invitation: { email: invitation.email, firstName: invitation.firstName, lastName: invitation.lastName },
    };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
export async function acceptDeliveryAgentInvitation(input: {
  token: string; password: string; firstName: string; lastName: string;
}) {
  const tokenHash = hashRefreshToken(input.token);
  const passwordHash = await hashPassword(input.password);
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ id: string; email: string; firstName: string; lastName: string }>>`
      SELECT id, email, "firstName", "lastName"
      FROM delivery_agent_invitations
      WHERE "tokenHash" = ${tokenHash} AND status = 'PENDING' AND "expiresAt" > NOW()
      FOR UPDATE
    `;
    const invitation = rows[0];
    if (!invitation) throw new AppError("This delivery partner invitation is invalid, expired, or already used", 400);
    await tx.$executeRaw`
      UPDATE delivery_agent_invitations
      SET status = 'ACCEPTED', "acceptedAt" = NOW(), "updatedAt" = NOW()
      WHERE id = ${invitation.id}::uuid AND status = 'PENDING' AND "expiresAt" > NOW()
    `;
    const existing = await tx.deliveryAgentAccount.findUnique({
      where: { email: invitation.email }, select: { id: true },
    });
    if (existing) throw new AppError("A delivery partner account already exists for this invitation", 409);
    const account = await tx.deliveryAgentAccount.create({
      data: {
        email: invitation.email,
        firstName: input.firstName.trim(),
        lastName: input.lastName.trim(),
        passwordHash,
        status: "ACTIVE",
        emailVerifiedAt: new Date(),
      },
    });
    const agentCode = `CCB-AG-${account.id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
    await tx.deliveryAgentProfile.create({
      data: { deliveryAgentAccountId: account.id, agentCode },
    });
    await suppressInvitationEmail(tx, invitation.id);
    return { id: account.id, email: account.email, firstName: account.firstName, lastName: account.lastName };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
