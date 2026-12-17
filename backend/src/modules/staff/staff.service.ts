import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import { hashPassword, verifyPassword } from "../../common/utils/password";
import { generateAccessToken } from "../../common/utils/jwt";
import { generateRefreshToken, hashRefreshToken } from "../../common/utils/refreshToken";
import { REFRESH_TOKEN_EXPIRES_IN_DAYS } from "../../config/auth";
import { createAuditLog } from "../../common/utils/audit-log";
import { publishNotificationEvent } from "../notifications/notification-outbox.publisher";
import { env } from "../../config/env";
import { isValidStaffInvitationAcceptanceUrl } from "../../config/url-validation";
import { encryptInvitationSecret, getInvitationEncryptionKeyring } from "./staff-invitation-encryption";

const invitationDaysMax = 30;

type RequestMetadata = { ipAddress?: string; userAgent?: string };

function expiryFromDays(days: number): Date {
  const expiry = new Date();
  expiry.setDate(expiry.getDate() + days);
  return expiry;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

async function invitationExpiryFromDays(
  tx: Prisma.TransactionClient,
  days: number,
): Promise<Date> {
  const [row] = await tx.$queryRaw<Array<{ expiresAt: Date }>>`
    SELECT NOW() + (${days} * INTERVAL '1 day') AS "expiresAt"
  `;
  if (!row?.expiresAt) throw new Error("Could not calculate invitation expiry");
  return row.expiresAt;
}

async function invitationExpiryFromHours(
  tx: Prisma.TransactionClient,
  hours: number,
): Promise<Date> {
  const [row] = await tx.$queryRaw<Array<{ expiresAt: Date }>>`
    SELECT NOW() + (${hours} * INTERVAL '1 hour') AS "expiresAt"
  `;
  if (!row?.expiresAt) throw new Error("Could not calculate invitation expiry");
  return row.expiresAt;
}

async function getStaffManagerContext(
  tx: Prisma.TransactionClient,
  actorId: string,
  additionalStaffIds: string[] = [],
) {
  // Serialize permission-sensitive mutations with role and status changes.
  const lockIds = [...new Set([actorId, ...additionalStaffIds])].sort();
  await tx.$queryRaw`SELECT id FROM staff_accounts
    WHERE id = ANY(${lockIds}::uuid[])
    ORDER BY id
    FOR UPDATE`;

  const actor = await tx.staffAccount.findUnique({
    where: { id: actorId },
    select: {
      status: true,
      roles: {
        select: {
          role: {
            select: {
              name: true,
              permissions: { select: { permission: { select: { name: true } } } },
            },
          },
        },
      },
    },
  });

  if (!actor || actor.status !== "ACTIVE") {
    throw new AppError("Active staff account required", 403);
  }

  const actorRoleNames = actor.roles.map(({ role }) => role.name);
  const actorPermissions = new Set(actor.roles.flatMap(({ role }) =>
    role.permissions.map(({ permission }) => permission.name),
  ));
  if (!actorPermissions.has("staff.manage")) {
    throw new AppError("You do not have permission to manage staff roles", 403);
  }

  return { actorRoleNames, actorPermissions };
}

async function getDelegableRoles(
  tx: Prisma.TransactionClient,
  actorId: string,
  roleIds: string[],
  additionalStaffIds: string[] = [],
) {
  if (new Set(roleIds).size !== roleIds.length) {
    throw new AppError("Duplicate staff roles are not allowed", 400);
  }

  const { actorRoleNames, actorPermissions } = await getStaffManagerContext(
    tx,
    actorId,
    additionalStaffIds,
  );
  const isBusinessOwner = actorRoleNames.includes("BUSINESS_OWNER");

  const roles = await tx.role.findMany({
    where: { id: { in: roleIds } },
    select: {
      id: true,
      name: true,
      permissions: { select: { permission: { select: { name: true } } } },
    },
  });

  if (roles.length !== new Set(roleIds).size) {
    throw new AppError("One or more selected roles do not exist", 400);
  }

  for (const role of roles) {
    if (role.name === "CUSTOMER") {
      throw new AppError("Customer is not a staff role", 400);
    }
    if (role.name === "DELIVERY_AGENT") {
      throw new AppError("Delivery partners must be invited through delivery partner invitations", 400);
    }
    if (role.name === "BUSINESS_OWNER" && !isBusinessOwner) {
      throw new AppError("Only a business owner can delegate the BUSINESS_OWNER role", 403);
    }
    if (!isBusinessOwner && role.permissions.some(({ permission }) => !actorPermissions.has(permission.name))) {
      throw new AppError(`You are not authorized to delegate the ${role.name} role`, 403);
    }
  }

  return { roles, actorRoleNames };
}

async function queueStaffInvitationEmail(
  tx: Prisma.TransactionClient,
  input: { invitationId: string; email: string; token: string; tokenHash: string },
) {
  if (!env.STAFF_INVITATION_ENCRYPTION_KEY && !env.STAFF_INVITATION_ENCRYPTION_KEYRING) {
    throw new AppError("Staff invitation email encryption is not configured", 503);
  }
  const configuredUrl = env.STAFF_INVITATION_ACCEPTANCE_URL ??
    (env.APP_BASE_URL ? new URL("/staff/accept-invitation", env.APP_BASE_URL).toString() : undefined);
  if (!configuredUrl) {
    throw new AppError("Staff invitation acceptance URL is not configured", 503);
  }
  const acceptanceUrl = new URL(configuredUrl);
  if (!isValidStaffInvitationAcceptanceUrl(acceptanceUrl.toString(), env.NODE_ENV)) {
    throw new AppError("Staff invitation acceptance URL is invalid", 503);
  }
  const encryptionKeyring = getInvitationEncryptionKeyring(
    env.STAFF_INVITATION_ENCRYPTION_KEY,
    env.STAFF_INVITATION_ENCRYPTION_KEYRING,
    env.STAFF_INVITATION_ENCRYPTION_ACTIVE_KEY_ID,
  );
  const encryptedToken = encryptInvitationSecret(input.token, encryptionKeyring);
  const templateData: Prisma.InputJsonObject = {
    invitationId: input.invitationId,
    encryptedToken: {
      version: encryptedToken.version,
      algorithm: encryptedToken.algorithm,
      keyId: encryptedToken.keyId,
      nonce: encryptedToken.nonce,
      authTag: encryptedToken.authTag,
      ciphertext: encryptedToken.ciphertext,
    },
  };
  const delivery = await tx.notificationEmailDelivery.create({
    data: {
      recipientEmail: input.email,
      templateKey: "staff.invitation",
      templateData,
      eventRecipientKey: `staff-invitation:${input.invitationId}:${input.tokenHash}`,
      status: "QUEUED",
      nextAttemptAt: new Date(),
    },
    select: { id: true, status: true },
  });
  return delivery;
}

async function suppressStaffInvitationDeliveries(
  tx: Prisma.TransactionClient,
  invitationId: string,
) {
  await tx.staffInvitationAcceptanceSession.updateMany({
    where: { invitationId, consumedAt: null, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  await tx.notificationEmailDelivery.updateMany({
    where: {
      templateKey: "staff.invitation",
      eventRecipientKey: { startsWith: `staff-invitation:${invitationId}:` },
      status: { in: ["QUEUED", "RETRYING", "PROCESSING"] },
    },
    data: {
      status: "SUPPRESSED",
      suppressedAt: new Date(),
      lockedAt: null,
      lockedBy: null,
      lastError: "Invitation token was rotated or invalidated",
    },
  });
}

async function expireStaffInvitations(
  tx: Prisma.TransactionClient,
  email?: string,
): Promise<void> {
  const emailFilter = email ? Prisma.sql`AND email = ${email}` : Prisma.empty;
  const expired = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id
    FROM staff_invitations
    WHERE status = 'PENDING'
      AND "expiresAt" <= NOW()
      ${emailFilter}
    ORDER BY id
    FOR UPDATE
  `;

  if (!expired.length) return;

  const invitationIds = expired.map(({ id }) => id);
  await tx.staffInvitation.updateMany({
    where: { id: { in: invitationIds }, status: "PENDING" },
    data: { status: "EXPIRED" },
  });

  for (const invitationId of invitationIds) {
    await suppressStaffInvitationDeliveries(tx, invitationId);
  }
}

export async function createStaffInvitation(
  actorId: string,
  input: { email: string; roleIds: string[]; expiresInDays?: number | undefined },
  metadata: RequestMetadata = {},
) {
  const email = normalizeEmail(input.email);
  if (input.expiresInDays !== undefined &&
      (input.expiresInDays < 1 || input.expiresInDays > invitationDaysMax)) {
    throw new AppError(`Invitation expiry must be between 1 and ${invitationDaysMax} days`, 400);
  }
  if (!input.roleIds.length) throw new AppError("At least one staff role is required", 400);

  const token = crypto.randomBytes(32).toString("hex");
  const invitation = await prisma.$transaction(async (tx) => {
    // Delegation permissions are checked inside this transaction against the
    // current staff account and role assignments.
    const { roles } = await getDelegableRoles(tx, actorId, input.roleIds);

    // Serialize invitation creation for the same normalized email address.
    // The pending-invitation check alone is not safe under concurrent requests:
    // two transactions could both observe no pending row before either inserts.
    await tx.$executeRaw`
      SELECT pg_advisory_xact_lock(hashtextextended(${email}, 0))
    `;

    await expireStaffInvitations(tx, email);

    const existingStaff = await tx.staffAccount.findUnique({
      where: { email },
      select: { id: true, status: true },
    });
    if (existingStaff && existingStaff.status !== "PENDING_SETUP") {
      throw new AppError("A staff account already exists for this email address", 409);
    }

    const pending = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM staff_invitations
      WHERE email = ${email}
        AND status = 'PENDING'
        AND "expiresAt" > NOW()
      LIMIT 1
    `;
    if (pending.length) {
      throw new AppError("A pending invitation already exists for this email address", 409);
    }

    const expiresAt = input.expiresInDays === undefined
      ? await invitationExpiryFromHours(tx, env.STAFF_INVITATION_TTL_HOURS)
      : await invitationExpiryFromDays(tx, input.expiresInDays);
    const createdBase = await tx.staffInvitation.create({
      data: {
        email,
        tokenHash: hashRefreshToken(token),
        expiresAt,
        createdByStaffAccountId: actorId,
      },
    });
    await tx.staffInvitationRole.createMany({
      data: roles.map((role) => ({ invitationId: createdBase.id, roleId: role.id })),
    });
    const delivery = await queueStaffInvitationEmail(tx, {
      invitationId: createdBase.id,
      email,
      token,
      tokenHash: hashRefreshToken(token),
    });
    const created = await tx.staffInvitation.findUniqueOrThrow({
      where: { id: createdBase.id },
      include: { roles: { include: { role: { select: { id: true, name: true } } } } },
    });
    await createAuditLog(tx, {
      staffAccountId: actorId,
      action: "STAFF_INVITATION_CREATED",
      entity: "StaffInvitation",
      entityId: created.id,
      newValues: { email, roleNames: roles.map((role) => role.name), expiresAt: created.expiresAt.toISOString() },
      ...metadata,
    });
    return { invitation: created, delivery };
  });

  const { tokenHash: _tokenHash, ...safeInvitation } = invitation.invitation;
  void _tokenHash;
  return { invitation: safeInvitation, delivery: invitation.delivery };
}

export async function listStaffInvitations() {
  // Use the database clock for expiry decisions so the transition is
  // consistent with PostgreSQL timestamps and is not affected by app-server
  // clock skew or DateTime parameter precision.
  await prisma.$transaction(async (tx) => {
    await expireStaffInvitations(tx);
  });
  return prisma.staffInvitation.findMany({
    select: {
      id: true, email: true, status: true, expiresAt: true, acceptedAt: true,
      revokedAt: true, createdAt: true, updatedAt: true, createdByStaffAccountId: true,
      roles: { select: { role: { select: { id: true, name: true } } } },
      createdBy: { select: { id: true, firstName: true, lastName: true, email: true } },
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function resendStaffInvitation(
  actorId: string, invitationId: string, metadata: RequestMetadata = {},
) {
  const token = crypto.randomBytes(32).toString("hex");
  const updated = await prisma.$transaction(async (tx) => {
    await getStaffManagerContext(tx, actorId);
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM staff_invitations
      WHERE id = ${invitationId}::uuid
      FOR UPDATE
    `;
    if (!locked.length) throw new AppError("Staff invitation not found", 404);

    const invitation = await tx.staffInvitation.findUnique({ where: { id: invitationId } });
    if (!invitation) throw new AppError("Staff invitation not found", 404);
    const [expiryState] = await tx.$queryRaw<Array<{ isValid: boolean }>>`
      SELECT "expiresAt" > NOW() AS "isValid"
      FROM staff_invitations
      WHERE id = ${invitationId}::uuid
    `;
    if (invitation.status !== "PENDING" || !expiryState?.isValid) {
      throw new AppError("Only unexpired pending invitations can be resent", 409);
    }

    const expiresAt = await invitationExpiryFromHours(tx, env.STAFF_INVITATION_TTL_HOURS);
    const tokenHash = hashRefreshToken(token);
    const result = await tx.staffInvitation.update({
      where: { id: invitationId },
      data: { tokenHash, expiresAt },
    });
    await suppressStaffInvitationDeliveries(tx, invitationId);
    const delivery = await queueStaffInvitationEmail(tx, {
      invitationId,
      email: invitation.email,
      token,
      tokenHash,
    });
    await createAuditLog(tx, {
      staffAccountId: actorId,
      action: "STAFF_INVITATION_RESENT",
      entity: "StaffInvitation",
      entityId: invitationId,
      oldValues: { expiresAt: invitation.expiresAt.toISOString() },
      newValues: { expiresAt: result.expiresAt.toISOString() },
      ...metadata,
    });
    return { invitation: result, delivery };
  });
  const { tokenHash: _tokenHash, ...safeInvitation } = updated.invitation;
  void _tokenHash;
  return { invitation: safeInvitation, delivery: updated.delivery };
}

export async function updateStaffInvitationRoles(
  actorId: string,
  invitationId: string,
  roleIds: string[],
  metadata: RequestMetadata = {},
) {
  if (!roleIds.length) throw new AppError("An invitation must contain at least one role", 400);

  return prisma.$transaction(async (tx) => {
    const { roles } = await getDelegableRoles(tx, actorId, roleIds);
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM staff_invitations
      WHERE id = ${invitationId}::uuid
      FOR UPDATE
    `;
    if (!locked.length) throw new AppError("Staff invitation not found", 404);

    const invitation = await tx.staffInvitation.findUnique({
      where: { id: invitationId },
      include: { roles: { include: { role: { select: { name: true } } } } },
    });
    if (!invitation) throw new AppError("Staff invitation not found", 404);
    const [expiryState] = await tx.$queryRaw<Array<{ isValid: boolean }>>`
      SELECT "expiresAt" > NOW() AS "isValid"
      FROM staff_invitations
      WHERE id = ${invitationId}::uuid
    `;
    if (invitation.status !== "PENDING" || !expiryState?.isValid) {
      throw new AppError("Only unexpired pending invitations can be edited", 409);
    }

    const previousRoles = invitation.roles.map(({ role }) => role.name);
    await tx.staffInvitationRole.deleteMany({ where: { invitationId } });
    await tx.staffInvitationRole.createMany({
      data: roles.map((role) => ({ invitationId, roleId: role.id })),
    });
    const updated = await tx.staffInvitation.findUniqueOrThrow({
      where: { id: invitationId },
      include: { roles: { include: { role: { select: { id: true, name: true } } } } },
    });
    await createAuditLog(tx, {
      staffAccountId: actorId,
      action: "STAFF_INVITATION_ROLES_UPDATED",
      entity: "StaffInvitation",
      entityId: invitationId,
      oldValues: { roleNames: previousRoles },
      newValues: { roleNames: roles.map((role) => role.name) },
      ...metadata,
    });
    const { tokenHash: _tokenHash, ...safeUpdated } = updated;
    void _tokenHash;
    return safeUpdated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function revokeStaffInvitation(actorId: string, invitationId: string, metadata: RequestMetadata = {}) {
  return prisma.$transaction(async (tx) => {
    await getStaffManagerContext(tx, actorId);
    await tx.$queryRaw`SELECT id FROM staff_invitations WHERE id = ${invitationId}::uuid FOR UPDATE`;
    const invitation = await tx.staffInvitation.findUnique({ where: { id: invitationId } });
    if (!invitation) throw new AppError("Staff invitation not found", 404);
    if (invitation.status !== "PENDING") throw new AppError("Only pending invitations can be revoked", 409);

    const updated = await tx.staffInvitation.update({
      where: { id: invitationId },
      data: { status: "REVOKED", revokedAt: new Date() },
    });
    await suppressStaffInvitationDeliveries(tx, invitationId);
    await createAuditLog(tx, {
      staffAccountId: actorId,
      action: "STAFF_INVITATION_REVOKED",
      entity: "StaffInvitation",
      entityId: invitationId,
      oldValues: { status: invitation.status },
      newValues: { status: updated.status },
      ...metadata,
    });
    const { tokenHash: _tokenHash, ...safeUpdated } = updated;
    void _tokenHash;
    return safeUpdated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function exchangeStaffInvitationToken(token: string) {
  const tokenHash = hashRefreshToken(token);
  const sessionToken = crypto.randomBytes(32).toString("base64url");
  const expiresAt = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM staff_invitations
      WHERE "tokenHash" = ${tokenHash}
        AND status = 'PENDING'
        AND "expiresAt" > NOW()
      FOR UPDATE
    `;
    const lockedInvitation = locked[0];
    if (!lockedInvitation) {
      throw new AppError("This staff invitation is invalid or expired", 400);
    }

    const invitation = await tx.staffInvitation.findUnique({
      where: { id: lockedInvitation.id },
      select: {
        email: true,
        expiresAt: true,
        roles: { select: { role: { select: { name: true } } } },
        createdBy: { select: { firstName: true, lastName: true, email: true } },
      },
    });
    if (!invitation || !invitation.roles.length) {
      throw new AppError("This staff invitation is invalid or has no assigned roles", 409);
    }

    await tx.staffInvitationAcceptanceSession.updateMany({
      where: { invitationId: lockedInvitation.id, consumedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    const [expiry] = await tx.$queryRaw<Array<{ expiresAt: Date }>>`
      SELECT NOW() + (${env.STAFF_INVITATION_ACCEPTANCE_SESSION_TTL_MINUTES} * INTERVAL '1 minute') AS "expiresAt"
    `;
    if (!expiry?.expiresAt) throw new Error("Could not calculate invitation session expiry");
    await tx.staffInvitationAcceptanceSession.create({
      data: {
        invitationId: lockedInvitation.id,
        tokenHash: hashRefreshToken(sessionToken),
        expiresAt: expiry.expiresAt,
      },
    });
    return {
      expiresAt: expiry.expiresAt,
      invitation: {
        email: invitation.email,
        expiresAt: invitation.expiresAt,
        roles: invitation.roles.map(({ role }) => role.name),
        invitedBy: invitation.createdBy
          ? [invitation.createdBy.firstName, invitation.createdBy.lastName].filter(Boolean).join(" ") || invitation.createdBy.email
          : "Former staff member",
      },
    };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  return { sessionToken, ...expiresAt };
}

export async function acceptStaffInvitation(input: {
  sessionToken: string; password: string; firstName: string; lastName: string;
}) {
  const sessionHash = hashRefreshToken(input.sessionToken);
  return prisma.$transaction(async (tx) => {
    // Always acquire locks in the same order as resend/revoke/exchange:
    // invitation first, then acceptance session. Locking both sides of a JOIN
    // leaves PostgreSQL free to acquire them in either order and can deadlock
    // against resend/revoke (which lock the invitation before updating sessions).
    // The initial lookup is intentionally unlocked; every security predicate is
    // rechecked while holding the corresponding row lock below.
    const candidate = await tx.$queryRaw<Array<{ sessionId: string; invitationId: string }>>`
      SELECT id AS "sessionId", "invitationId"
      FROM staff_invitation_acceptance_sessions
      WHERE "tokenHash" = ${sessionHash}
      LIMIT 1
    `;
    const candidateSession = candidate[0];
    if (!candidateSession) {
      throw new AppError("This staff invitation session is invalid or expired", 400);
    }

    const lockedInvitation = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id
      FROM staff_invitations
      WHERE id = ${candidateSession.invitationId}::uuid
        AND status = 'PENDING'
        AND "expiresAt" > NOW()
      FOR UPDATE
    `;
    if (!lockedInvitation.length) {
      throw new AppError("This staff invitation session is invalid or expired", 400);
    }

    const lockedSession = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id
      FROM staff_invitation_acceptance_sessions
      WHERE id = ${candidateSession.sessionId}::uuid
        AND "invitationId" = ${candidateSession.invitationId}::uuid
        AND "tokenHash" = ${sessionHash}
        AND "consumedAt" IS NULL
        AND "revokedAt" IS NULL
        AND "expiresAt" > NOW()
      FOR UPDATE
    `;
    const lockedSessionId = lockedSession[0]?.id;
    if (!lockedSessionId) {
      throw new AppError("This staff invitation session is invalid or expired", 400);
    }

    const invitation = await tx.staffInvitation.findUnique({
      where: { id: candidateSession.invitationId },
      include: { roles: { select: { roleId: true, role: { select: { name: true } } } } },
    });
    if (!invitation || invitation.status !== "PENDING") {
      throw new AppError("This staff invitation is invalid, expired, or already used", 400);
    }
    if (!invitation.roles.length) throw new AppError("This invitation has no assigned staff roles", 409);
    if (invitation.roles.some(({ role }) => role.name === "DELIVERY_AGENT")) {
      throw new AppError("Delivery partners must complete a delivery partner invitation", 409);
    }

    const claimed = await tx.$queryRaw<Array<{ id: string }>>`
      UPDATE staff_invitations
      SET status = 'ACCEPTED', "acceptedAt" = NOW(), "updatedAt" = NOW()
      WHERE id = ${invitation.id}::uuid
        AND status = 'PENDING'
        AND "expiresAt" > NOW()
      RETURNING id
    `;
    if (claimed.length !== 1) {
      throw new AppError("This staff invitation has already been used", 409);
    }

    const consumedSession = await tx.$executeRaw`
      UPDATE staff_invitation_acceptance_sessions
      SET "consumedAt" = NOW(), "updatedAt" = NOW()
      WHERE id = ${lockedSessionId}::uuid
        AND "tokenHash" = ${sessionHash}
        AND "consumedAt" IS NULL
        AND "revokedAt" IS NULL
        AND "expiresAt" > NOW()
    `;
    if (consumedSession !== 1) {
      throw new AppError("This staff invitation session has already been used", 409);
    }

    const passwordHash = await hashPassword(input.password);
    const existing = await tx.staffAccount.findUnique({ where: { email: invitation.email } });
    if (existing && existing.status !== "PENDING_SETUP") {
      throw new AppError("A staff account already exists for this invitation", 409);
    }

    const staff = existing
      ? await tx.staffAccount.update({
          where: { id: existing.id },
          data: {
            firstName: input.firstName.trim(),
            lastName: input.lastName.trim(),
            passwordHash,
            status: "ACTIVE",
            emailVerifiedAt: new Date(),
          },
        })
      : await tx.staffAccount.create({
          data: {
            email: invitation.email,
            firstName: input.firstName.trim(),
            lastName: input.lastName.trim(),
            passwordHash,
            status: "ACTIVE",
            emailVerifiedAt: new Date(),
          },
        });

    await tx.staffAccountRole.deleteMany({ where: { staffAccountId: staff.id } });
    await tx.staffAccountRole.createMany({
      data: invitation.roles.map(({ roleId }) => ({
        staffAccountId: staff.id,
        roleId,
        ...(invitation.createdByStaffAccountId ? { assignedByStaffAccountId: invitation.createdByStaffAccountId } : {}),
      })),
    });
    if (invitation.roles.some(({ role }) => role.name === "DELIVERY_AGENT")) {
      const agentCode = `CCB-AG-${staff.id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
      await tx.deliveryAgentProfile.upsert({
        where: { staffAccountId: staff.id },
        create: { staffAccountId: staff.id, agentCode },
        update: {},
      });
    }
    await createAuditLog(tx, {
      staffAccountId: staff.id,
      action: "STAFF_INVITATION_ACCEPTED",
      entity: "StaffInvitation",
      entityId: invitation.id,
      newValues: { staffAccountId: staff.id, roleNames: invitation.roles.map(({ role }) => role.name) },
    });
    return {
      id: staff.id,
      email: staff.email,
      firstName: staff.firstName,
      lastName: staff.lastName,
      status: staff.status,
      roles: invitation.roles.map(({ role }) => role.name),
    };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

async function staffAuthContext(staffId: string) {
  const staff = await prisma.staffAccount.findUnique({
    where: { id: staffId },
    include: {
      roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
    },
  });
  if (!staff || staff.status !== "ACTIVE" || !staff.passwordHash) {
    throw new AppError("Staff account is inactive", 403);
  }
  const roles = staff.roles.map(({ role }) => role.name);
  const permissions = [...new Set(staff.roles.flatMap(({ role }) =>
    role.permissions.map(({ permission }) => permission.name),
  ))];
  return { staff, roles, permissions };
}

function createStaffTokens(staffId: string, sessionVersion: number, roles: string[], permissions: string[]) {
  const accessToken = generateAccessToken({ sub: staffId, identityType: "STAFF", sessionVersion, roles, permissions });
  const refreshToken = generateRefreshToken();
  const expiresAt = expiryFromDays(REFRESH_TOKEN_EXPIRES_IN_DAYS);
  return { accessToken, refreshToken, refreshTokenHash: hashRefreshToken(refreshToken), expiresAt };
}

export async function loginStaff(
  input: { email: string; password: string },
  metadata: RequestMetadata = {},
) {
  const staff = await prisma.staffAccount.findUnique({ where: { email: normalizeEmail(input.email) } });
  if (!staff?.passwordHash) throw new AppError("Invalid email or password", 401);
  const valid = await verifyPassword(input.password, staff.passwordHash);
  if (!valid) throw new AppError("Invalid email or password", 401);
  if (staff.status !== "ACTIVE") throw new AppError("Staff account is inactive", 403);

  const context = await staffAuthContext(staff.id);
  if (context.roles.includes("DELIVERY_AGENT")) {
    throw new AppError("Delivery partners must use the delivery partner sign-in", 403);
  }
  const tokens = createStaffTokens(staff.id, staff.sessionVersion, context.roles, context.permissions);
  await prisma.$transaction(async (tx) => {
    // Use the same account row lock as staff status/role mutations so login
    // cannot issue a fresh session while an account is being suspended.
    await tx.$queryRaw`SELECT id FROM staff_accounts WHERE id = ${staff.id}::uuid FOR UPDATE`;
    const current = await tx.staffAccount.findUnique({
      where: { id: staff.id },
      select: { status: true, sessionVersion: true },
    });
    if (!current || current.status !== "ACTIVE" || current.sessionVersion !== staff.sessionVersion) {
      throw new AppError("Staff account security state changed. Please sign in again.", 401);
    }
    await tx.staffRefreshToken.create({
      data: {
        staffAccountId: staff.id,
        familyId: crypto.randomUUID(),
        tokenHash: tokens.refreshTokenHash,
        expiresAt: tokens.expiresAt,
      },
    });
    await createAuditLog(tx, {
      staffAccountId: staff.id,
      action: "STAFF_LOGIN_SUCCEEDED",
      entity: "StaffAccount",
      entityId: staff.id,
      ...metadata,
    });
  });
  return {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    staff: {
      id: staff.id, email: staff.email, firstName: staff.firstName, lastName: staff.lastName,
      roles: context.roles, permissions: context.permissions,
    },
  };
}

export async function revokeStaffRefreshToken(token: string, metadata: RequestMetadata = {}): Promise<void> {
  const tokenHash = hashRefreshToken(token);
  const stored = await prisma.staffRefreshToken.findUnique({
    where: { tokenHash },
    select: { staffAccountId: true, familyId: true },
  });
  if (!stored) return;
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${stored.staffAccountId}::text, 0))`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${stored.familyId}::text, 0))`;
    const revoked = await tx.staffRefreshToken.updateMany({
      where: { staffAccountId: stored.staffAccountId, familyId: stored.familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (revoked.count > 0) {
      await createAuditLog(tx, {
        staffAccountId: stored.staffAccountId,
        action: "STAFF_LOGOUT",
        entity: "StaffAccount",
        entityId: stored.staffAccountId,
        ...metadata,
      });
    }
  });
}

export async function refreshStaffAccessToken(input: { refreshToken: string }) {
  const tokenHash = hashRefreshToken(input.refreshToken);
  const stored = await prisma.staffRefreshToken.findUnique({ where: { tokenHash } });
  if (!stored) throw new AppError("Invalid or expired staff refresh token", 401);

  if (stored.revokedAt) {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${stored.familyId}::text, 0))`;
      await tx.staffRefreshToken.updateMany({
        where: { staffAccountId: stored.staffAccountId, familyId: stored.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });
    throw new AppError("Staff refresh token reuse detected; session revoked", 401);
  }
  if (stored.expiresAt <= new Date()) throw new AppError("Invalid or expired staff refresh token", 401);

  const context = await staffAuthContext(stored.staffAccountId);
  const tokens = createStaffTokens(context.staff.id, context.staff.sessionVersion, context.roles, context.permissions);
  const rotationSucceeded = await prisma.$transaction(async (tx) => {
    // Serialize all rotations and replay revocations within this staff session family.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${stored.familyId}::text, 0))`;
    const now = new Date();
    const claimed = await tx.staffRefreshToken.updateMany({
      where: { id: stored.id, staffAccountId: stored.staffAccountId, familyId: stored.familyId, revokedAt: null, expiresAt: { gt: now } },
      data: { revokedAt: now },
    });
    if (claimed.count !== 1) {
      const current = await tx.staffRefreshToken.findUnique({ where: { id: stored.id }, select: { revokedAt: true } });
      if (current?.revokedAt) {
        await tx.staffRefreshToken.updateMany({
          where: { staffAccountId: stored.staffAccountId, familyId: stored.familyId, revokedAt: null },
          data: { revokedAt: now },
        });
      }
      return false;
    }
    await tx.staffRefreshToken.create({
      data: { staffAccountId: context.staff.id, familyId: stored.familyId, tokenHash: tokens.refreshTokenHash, expiresAt: tokens.expiresAt },
    });
    return true;
  });
  if (!rotationSucceeded) throw new AppError("Staff refresh token reuse detected; session revoked", 401);
  return { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken };
}

export async function requestStaffPasswordReset(
  email: string,
): Promise<void> {
  const normalizedEmail = normalizeEmail(email);
  const staff = await prisma.staffAccount.findUnique({
    where: { email: normalizedEmail },
    select: { id: true, email: true, firstName: true, status: true, emailVerifiedAt: true },
  });
  // Keep the public response identical for unknown, inactive and unverified staff.
  if (!staff || staff.status !== "ACTIVE" || !staff.emailVerifiedAt) return;

  const resetToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashRefreshToken(resetToken);
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${staff.id}::text, 0))`;
    const current = await tx.staffAccount.findUnique({
      where: { id: staff.id },
      select: { email: true, firstName: true, status: true, emailVerifiedAt: true },
    });
    if (!current || current.status !== "ACTIVE" || !current.emailVerifiedAt) return;

    await tx.staffPasswordResetToken.updateMany({
      where: { staffAccountId: staff.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    await tx.staffPasswordResetToken.create({
      data: { staffAccountId: staff.id, tokenHash, expiresAt },
    });
    await tx.notificationEmailDelivery.create({
      data: {
        recipientEmail: current.email,
        templateKey: "staff.password-reset",
        templateData: {
          firstName: current.firstName,
          actionUrl:
            (env.STAFF_PASSWORD_RESET_URL ?? `${env.APP_BASE_URL}/reset-password`) +
            "#token=" +
            encodeURIComponent(resetToken),
        },
      },
    });
  });
}

export async function resetStaffPassword(input: { token: string; newPassword: string }): Promise<void> {
  const tokenHash = hashRefreshToken(input.token);
  const stored = await prisma.staffPasswordResetToken.findUnique({
    where: { tokenHash },
    select: { id: true, staffAccountId: true, expiresAt: true, consumedAt: true },
  });
  if (!stored || stored.consumedAt || stored.expiresAt <= new Date()) {
    throw new AppError("This password reset link is invalid or expired", 400);
  }

  const passwordHash = await hashPassword(input.newPassword);
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${stored.staffAccountId}::text, 0))`;
    const currentToken = await tx.staffPasswordResetToken.findUnique({
      where: { id: stored.id },
      select: { id: true, staffAccountId: true, expiresAt: true, consumedAt: true },
    });
    if (!currentToken || currentToken.consumedAt || currentToken.expiresAt <= new Date()) {
      throw new AppError("This password reset link is invalid or expired", 400);
    }

    const now = new Date();
    const claimed = await tx.staffPasswordResetToken.updateMany({
      where: { id: currentToken.id, staffAccountId: currentToken.staffAccountId, consumedAt: null, expiresAt: { gt: now } },
      data: { consumedAt: now },
    });
    if (claimed.count !== 1) throw new AppError("This password reset link is invalid or expired", 400);

    const updated = await tx.staffAccount.updateMany({
      where: { id: currentToken.staffAccountId, status: "ACTIVE", emailVerifiedAt: { not: null } },
      data: { passwordHash, sessionVersion: { increment: 1 } },
    });
    if (updated.count !== 1) throw new AppError("This password reset link is invalid or expired", 400);

    await tx.staffRefreshToken.updateMany({
      where: { staffAccountId: currentToken.staffAccountId, revokedAt: null },
      data: { revokedAt: now },
    });
    await tx.staffPasswordResetToken.updateMany({
      where: { staffAccountId: currentToken.staffAccountId, id: { not: currentToken.id }, consumedAt: null },
      data: { consumedAt: now },
    });
    await createAuditLog(tx, {
      staffAccountId: currentToken.staffAccountId,
      action: "STAFF_PASSWORD_RESET",
      entity: "StaffAccount",
      entityId: currentToken.staffAccountId,
    });
  });
}

export async function getStaffProfile(staffId: string) {
  const { staff, roles, permissions } = await staffAuthContext(staffId);
  return {
    id: staff.id, email: staff.email, firstName: staff.firstName, lastName: staff.lastName,
    status: staff.status, emailVerifiedAt: staff.emailVerifiedAt, createdAt: staff.createdAt,
    roles, permissions,
  };
}

export async function listStaffRoles(actorId: string) {
  const actor = await prisma.staffAccount.findUnique({
    where: { id: actorId },
    select: {
      status: true,
      roles: {
        select: {
          role: {
            select: {
              name: true,
              permissions: { select: { permission: { select: { name: true } } } },
            },
          },
        },
      },
    },
  });

  if (!actor || actor.status !== "ACTIVE") {
    throw new AppError("Active staff account required", 403);
  }

  const actorRoleNames = actor.roles.map(({ role }) => role.name);
  const actorPermissions = new Set(actor.roles.flatMap(({ role }) =>
    role.permissions.map(({ permission }) => permission.name),
  ));

  // A staff.read-only user can view invitation history without receiving
  // roles they cannot delegate.
  if (!actorPermissions.has("staff.manage")) return [];

  const isBusinessOwner = actorRoleNames.includes("BUSINESS_OWNER");
  const roles = await prisma.role.findMany({
    where: { name: { not: "CUSTOMER" } },
    select: {
      id: true,
      name: true,
      description: true,
      permissions: { select: { permission: { select: { name: true } } } },
    },
    orderBy: { name: "asc" },
  });

  return roles.filter((role) =>
    (role.name !== "BUSINESS_OWNER" || isBusinessOwner) &&
    (isBusinessOwner || role.permissions.every(({ permission }) => actorPermissions.has(permission.name))),
  );
}

export async function listStaffAccounts() {
  return prisma.staffAccount.findMany({
    select: {
      id: true, email: true, firstName: true, lastName: true, status: true,
      createdAt: true, updatedAt: true,
      roles: { select: { role: { select: { id: true, name: true } } } },
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function updateStaffAccountRoles(
  actorId: string, staffId: string, roleIds: string[], metadata: RequestMetadata = {},
) {
  if (!roleIds.length) throw new AppError("An active staff account must have at least one role", 400);
  return prisma.$transaction(async (tx) => {
    const { roles } = await getDelegableRoles(tx, actorId, roleIds, [staffId]);
    const target = await tx.staffAccount.findUnique({
      where: { id: staffId },
      include: { roles: { include: { role: { select: { name: true } } } } },
    });
    if (!target) throw new AppError("Staff account not found", 404);
    if (target.id === actorId && !roles.some(({ name }) => name === "BUSINESS_OWNER")) {
      throw new AppError("You cannot change your own staff roles", 403);
    }
    const previousRoles = target.roles.map(({ role }) => role.name);
    if (target.status === "ACTIVE" && previousRoles.includes("BUSINESS_OWNER") && !roles.some(({ name }) => name === "BUSINESS_OWNER")) {
      const otherActiveOwners = await tx.staffAccountRole.count({
        where: {
          role: { is: { name: "BUSINESS_OWNER" } },
          staffAccountId: { not: staffId },
          staffAccount: { is: { status: "ACTIVE" } },
        },
      });
      if (otherActiveOwners === 0) {
        throw new AppError("The last active business owner cannot lose the BUSINESS_OWNER role", 409);
      }
    }
    await tx.staffAccount.update({
      where: { id: staffId },
      data: { sessionVersion: { increment: 1 } },
    });
    await tx.staffAccountRole.deleteMany({ where: { staffAccountId: staffId } });
    await tx.staffAccountRole.createMany({
      data: roles.map((role) => ({ staffAccountId: staffId, roleId: role.id, assignedByStaffAccountId: actorId })),
    });
    await createAuditLog(tx, {
      staffAccountId: actorId,
      action: "STAFF_ROLES_UPDATED",
      entity: "StaffAccount",
      entityId: staffId,
      oldValues: { roleNames: previousRoles },
      newValues: { roleNames: roles.map((role) => role.name) },
      ...metadata,
    });
    const nextRoles = roles.map((role) => role.name);
    if (JSON.stringify([...previousRoles].sort()) !== JSON.stringify([...nextRoles].sort())) {
      await publishNotificationEvent(tx, {
        eventType: "staff.security_event",
        aggregateType: "STAFF",
        aggregateId: staffId,
        deduplicationKey: crypto.randomUUID(),
        payload: {
          actorStaffAccountId: actorId,
          targetStaffAccountId: staffId,
          action: "Staff roles updated",
          previousRoles,
          newRoles: nextRoles,
        },
      });
    }
    return tx.staffAccount.findUniqueOrThrow({
      where: { id: staffId },
      select: {
        id: true, email: true, firstName: true, lastName: true, status: true,
        roles: { select: { role: { select: { id: true, name: true } } } },
      },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function updateStaffAccountStatus(
  actorId: string, staffId: string, status: "ACTIVE" | "SUSPENDED" | "DEACTIVATED",
  metadata: RequestMetadata = {},
) {
  if (actorId === staffId && status !== "ACTIVE") throw new AppError("You cannot suspend or deactivate your own account", 403);
  return prisma.$transaction(async (tx) => {
    await getStaffManagerContext(tx, actorId, [staffId]);
    const target = await tx.staffAccount.findUnique({
      where: { id: staffId },
      include: { roles: { include: { role: { select: { name: true } } } } },
    });
    if (!target) throw new AppError("Staff account not found", 404);
    if (target.status === "PENDING_SETUP") throw new AppError("Pending staff setup must be completed through an invitation", 409);
    if (status === "ACTIVE" && target.roles.length === 0) {
      throw new AppError("A staff account must have at least one role before activation", 409);
    }
    if (target.status === "ACTIVE" && status !== "ACTIVE" && target.roles.some(({ role }) => role.name === "BUSINESS_OWNER")) {
      const otherActiveOwners = await tx.staffAccountRole.count({
        where: {
          role: { is: { name: "BUSINESS_OWNER" } },
          staffAccountId: { not: staffId },
          staffAccount: { is: { status: "ACTIVE" } },
        },
      });
      if (otherActiveOwners === 0) {
        throw new AppError("The last active business owner cannot be suspended or deactivated", 409);
      }
    }
    const updated = await tx.staffAccount.update({ where: { id: staffId }, data: { status, sessionVersion: { increment: 1 } } });
    if (status !== "ACTIVE") {
      await tx.staffRefreshToken.updateMany({
        where: { staffAccountId: staffId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    await createAuditLog(tx, {
      staffAccountId: actorId,
      action: "STAFF_STATUS_UPDATED",
      entity: "StaffAccount",
      entityId: staffId,
      oldValues: { status: target.status },
      newValues: { status },
      ...metadata,
    });
    if (target.status !== status) {
      await publishNotificationEvent(tx, {
        eventType: "staff.security_event",
        aggregateType: "STAFF",
        aggregateId: staffId,
        deduplicationKey: crypto.randomUUID(),
        payload: {
          actorStaffAccountId: actorId,
          targetStaffAccountId: staffId,
          action: "Staff account status changed to " + status,
          previousStatus: target.status,
          newStatus: status,
        },
      });
    }
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}