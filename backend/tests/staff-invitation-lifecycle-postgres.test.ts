import { randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashRefreshToken } from "../src/common/utils/refreshToken";

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) throw new Error("TEST_DATABASE_URL is required");
if (new URL(databaseUrl).pathname !== "/shop_db_test") {
  throw new Error("Staff invitation tests may only use shop_db_test");
}
process.env.DATABASE_URL = databaseUrl;
process.env.STAFF_INVITATION_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.STAFF_INVITATION_ACCEPTANCE_SESSION_TTL_MINUTES = "30";
process.env.APP_BASE_URL ??= "http://localhost:3000";

const pool = new Pool({ connectionString: databaseUrl, max: 3 });
const suffix = randomUUID();
const actorId = randomUUID();
const actorRoleId = randomUUID();
const roleAId = randomUUID();
const roleBId = randomUUID();
const staffManagePermissionId = randomUUID();
const actorEmail = `invitation-admin-${suffix}@test.local`;
const actorRoleName = `TEST_INVITATION_ADMIN_${suffix.replaceAll("-", "").toUpperCase()}`;
const roleAName = `TEST_INVITATION_ROLE_A_${suffix.replaceAll("-", "").toUpperCase()}`;
const roleBName = `TEST_INVITATION_ROLE_B_${suffix.replaceAll("-", "").toUpperCase()}`;
const invitationIds: string[] = [];
const acceptedStaffIds: string[] = [];
const auxiliaryStaffIds: string[] = [];

const [{ default: prisma, disconnectDatabase }, staffService, encryption] = await Promise.all([
  import("../src/infrastructure/prisma/client"),
  import("../src/modules/staff/staff.service"),
  import("../src/modules/staff/staff-invitation-encryption"),
]);

const {
  acceptStaffInvitation: completeStaffInvitation,
  exchangeStaffInvitationToken,
  createStaffInvitation,
  listStaffInvitations,
  resendStaffInvitation,
  revokeStaffInvitation,
  updateStaffAccountRoles,
  updateStaffAccountStatus,
  updateStaffInvitationRoles,
} = staffService;

async function createInvitation(email: string, roleIds = [roleAId]) {
  const result = await createStaffInvitation(
    actorId,
    { email, roleIds },
    { ipAddress: "127.0.0.1", userAgent: "staff-invitation-integration-test" },
  );
  expect(result).not.toHaveProperty("invitationToken");
  invitationIds.push(result.invitation.id);
  const delivery = await prisma.notificationEmailDelivery.findFirst({
    where: {
      templateKey: "staff.invitation",
      eventRecipientKey: { startsWith: `staff-invitation:${result.invitation.id}:` },
    },
    orderBy: { createdAt: "desc" },
    select: { templateData: true },
  });
  if (!delivery || !delivery.templateData || typeof delivery.templateData !== "object" ||
      Array.isArray(delivery.templateData)) {
    throw new Error("Encrypted staff invitation email delivery was not queued");
  }
  const payload = delivery.templateData as Record<string, unknown>;
  const encryptedToken = payload.encryptedToken as Parameters<typeof encryption.decryptInvitationSecret>[0];
  const invitationToken = encryption.decryptInvitationSecret(
    encryptedToken,
    process.env.STAFF_INVITATION_ENCRYPTION_KEY!,
  );
  return { ...result, invitationToken };
}


async function getQueuedInvitationToken(invitationId: string): Promise<string> {
  const delivery = await prisma.notificationEmailDelivery.findFirst({
    where: {
      templateKey: "staff.invitation",
      eventRecipientKey: { startsWith: `staff-invitation:${invitationId}:` },
    },
    orderBy: { createdAt: "desc" },
    select: { templateData: true },
  });
  if (!delivery?.templateData || typeof delivery.templateData !== "object" ||
      Array.isArray(delivery.templateData)) {
    throw new Error("Encrypted staff invitation email delivery was not queued");
  }
  const payload = delivery.templateData as Record<string, unknown>;
  const encryptedToken = payload.encryptedToken as Parameters<typeof encryption.decryptInvitationSecret>[0];
  return encryption.decryptInvitationSecret(
    encryptedToken,
    process.env.STAFF_INVITATION_ENCRYPTION_KEY!,
  );
}

async function acceptStaffInvitation(input: {
  token: string;
  password: string;
  firstName: string;
  lastName: string;
}) {
  const session = await exchangeStaffInvitationToken(input.token);
  return completeStaffInvitation({
    sessionToken: session.sessionToken,
    password: input.password,
    firstName: input.firstName,
    lastName: input.lastName,
  });
}

describe("PostgreSQL staff invitation lifecycle", () => {
  beforeAll(async () => {
    const database = await pool.query("SELECT current_database() AS name");
    if (database.rows[0]?.name !== "shop_db_test") {
      throw new Error("Safety check failed: connected to the wrong database");
    }

    await pool.query(
      `INSERT INTO permissions (id, name, "createdAt")
       VALUES ($1, 'staff.manage', NOW())
       ON CONFLICT (name) DO NOTHING`,
      [staffManagePermissionId],
    );
    const permission = await pool.query(
      `SELECT id FROM permissions WHERE name = 'staff.manage'`,
    );
    const permissionId = permission.rows[0]?.id as string | undefined;
    if (!permissionId) throw new Error("staff.manage permission was not available");

    await pool.query(
      `INSERT INTO roles (id, name, "createdAt", "updatedAt")
       VALUES ($1, $2, NOW(), NOW()), ($3, $4, NOW(), NOW()), ($5, $6, NOW(), NOW())`,
      [actorRoleId, actorRoleName, roleAId, roleAName, roleBId, roleBName],
    );
    await pool.query(
      `INSERT INTO role_permissions (id, "roleId", "permissionId", "createdAt")
       VALUES ($1, $2, $3, NOW())`,
      [randomUUID(), actorRoleId, permissionId],
    );

    // The invitation actor must hold every permission attached to DELIVERY_AGENT
    // to legitimately delegate that role. Keep this fixture aligned with the
    // current role-permission configuration rather than bypassing authorization.
    await pool.query(
      `INSERT INTO role_permissions (id, "roleId", "permissionId", "createdAt")
       SELECT gen_random_uuid(), $1, delivery_permissions."permissionId", NOW()
       FROM role_permissions AS delivery_permissions
       JOIN roles AS delivery_role ON delivery_role.id = delivery_permissions."roleId"
       WHERE delivery_role.name = 'DELIVERY_AGENT'
       ON CONFLICT DO NOTHING`,
      [actorRoleId],
    );
    await pool.query(
      `INSERT INTO staff_accounts
       (id, email, "firstName", "lastName", status, "createdAt", "updatedAt")
       VALUES ($1, $2, 'Invitation', 'Administrator', 'ACTIVE', NOW(), NOW())`,
      [actorId, actorEmail],
    );
    await pool.query(
      `INSERT INTO staff_account_roles (id, "staffAccountId", "roleId", "assignedAt")
       VALUES ($1, $2, $3, NOW())`,
      [randomUUID(), actorId, actorRoleId],
    );
  });

  afterAll(async () => {
    const staffIds = [actorId, ...acceptedStaffIds, ...auxiliaryStaffIds];
    await pool.query(
      `DELETE FROM notification_outbox
       WHERE "aggregateType" = 'STAFF' AND "aggregateId" = ANY($1::text[])`,
      [staffIds],
    );
    await pool.query(
      `DELETE FROM audit_logs
       WHERE "staffAccountId" = ANY($1::uuid[])
          OR "entityId" = ANY($2::text[])`,
      [staffIds, invitationIds],
    );
    await pool.query(
      `DELETE FROM notification_email_deliveries
       WHERE "eventRecipientKey" LIKE ANY($1::text[])`,
      [invitationIds.map((id) => `staff-invitation:${id}:%`)],
    );
    await pool.query(
      `DELETE FROM staff_invitations WHERE id = ANY($1::uuid[])`,
      [invitationIds],
    );
    await pool.query(
      `DELETE FROM staff_accounts WHERE id = ANY($1::uuid[])`,
      [staffIds],
    );
    await pool.query(
      `DELETE FROM roles WHERE id = ANY($1::uuid[])`,
      [[actorRoleId, roleAId, roleBId]],
    );
    await disconnectDatabase();
    await pool.end();
  });

  it("publishes a security notification event when a staff account is suspended", async () => {
    const targetId = randomUUID();
    auxiliaryStaffIds.push(targetId);
    await pool.query(
      `INSERT INTO staff_accounts
       (id, email, "firstName", "lastName", status, "createdAt", "updatedAt")
       VALUES ($1, $2, 'Security', 'Target', 'ACTIVE', NOW(), NOW())`,
      [targetId, "security-target-" + suffix + "@test.local"],
    );

    const updated = await updateStaffAccountStatus(actorId, targetId, "SUSPENDED");
    expect(updated.status).toBe("SUSPENDED");

    const events = await pool.query(
      `SELECT "eventType", "aggregateType", "aggregateId", payload
       FROM notification_outbox
       WHERE "eventType" = 'staff.security_event' AND "aggregateId" = $1`,
      [targetId],
    );
    expect(events.rows).toHaveLength(1);
    expect(events.rows[0]).toMatchObject({
      eventType: "staff.security_event",
      aggregateType: "STAFF",
      aggregateId: targetId,
    });
    expect(events.rows[0].payload).toMatchObject({
      actorStaffAccountId: actorId,
      targetStaffAccountId: targetId,
      action: "Staff account status changed to SUSPENDED",
      previousStatus: "ACTIVE",
      newStatus: "SUSPENDED",
    });
  });

  it("uses the configured 30-minute acceptance session lifetime", async () => {
    const created = await createInvitation(`session-ttl-${suffix}@test.local`);
    const startedAt = Date.now();
    const session = await exchangeStaffInvitationToken(created.invitationToken);
    const lifetimeMs = session.expiresAt.getTime() - startedAt;

    expect(lifetimeMs).toBeGreaterThan(29 * 60 * 1000);
    expect(lifetimeMs).toBeLessThanOrEqual(30 * 60 * 1000 + 5000);
  });

  it("creates a normalized invitation, stores only the token hash, and rejects duplicate pending invitations", async () => {
    const rawEmail = `  New.Staff.${suffix}@Example.COM  `;
    const normalizedEmail = rawEmail.trim().toLowerCase();
    const created = await createInvitation(rawEmail, [roleAId, roleBId]);

    expect(created.invitation.email).toBe(normalizedEmail);
    expect(created.invitation.status).toBe("PENDING");
    expect(created.invitation.roles.map(({ role }) => role.id).sort()).toEqual(
      [roleAId, roleBId].sort(),
    );
    expect(created.invitation).not.toHaveProperty("tokenHash");
    expect(created.invitationToken).toMatch(/^[a-f0-9]{64}$/);
    expect(created).toHaveProperty("delivery.id");
    const queued = await pool.query(
      `SELECT "templateKey", "templateData", "eventRecipientKey", status
       FROM notification_email_deliveries
       WHERE "eventRecipientKey" LIKE $1`,
      [`staff-invitation:${created.invitation.id}:%`],
    );
    expect(queued.rows).toHaveLength(1);
    expect(queued.rows[0]).toMatchObject({
      templateKey: "staff.invitation",
      status: "QUEUED",
    });
    expect(JSON.stringify(queued.rows[0].templateData)).not.toContain(created.invitationToken);
    expect(queued.rows[0].templateData).toHaveProperty("encryptedToken.algorithm", "aes-256-gcm");

    const stored = await pool.query(
      `SELECT "tokenHash", status FROM staff_invitations WHERE id = $1`,
      [created.invitation.id],
    );
    expect(stored.rows[0].tokenHash).toBe(hashRefreshToken(created.invitationToken));
    expect(stored.rows[0].tokenHash).not.toBe(created.invitationToken);
    expect(stored.rows[0].status).toBe("PENDING");

    const audit = await pool.query(
      `SELECT action, "staffAccountId", "entityId"
       FROM audit_logs
       WHERE entity = 'StaffInvitation' AND "entityId" = $1`,
      [created.invitation.id],
    );
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0]).toMatchObject({
      action: "STAFF_INVITATION_CREATED",
      staffAccountId: actorId,
      entityId: created.invitation.id,
    });

    await expect(
      createInvitation(normalizedEmail, [roleAId]),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("allows only one pending invitation when concurrent requests target the same email", async () => {
    const email = `concurrent-create-${suffix}@test.local`;
    const attempts = await Promise.allSettled([
      createInvitation(email),
      createInvitation(email),
    ]);

    const successful = attempts.filter(
      (attempt): attempt is PromiseFulfilledResult<Awaited<ReturnType<typeof createInvitation>>> =>
        attempt.status === "fulfilled",
    );
    const rejected = attempts.filter((attempt) => attempt.status === "rejected");

    expect(successful).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toMatchObject({ statusCode: 409 });

    const pending = await pool.query(
      `SELECT COUNT(*)::int AS count
       FROM staff_invitations
       WHERE email = $1 AND status = 'PENDING' AND "expiresAt" > NOW()`,
      [email],
    );
    expect(pending.rows[0]?.count).toBe(1);
  });

  it("updates pending roles, rotates the token on resend, accepts the latest roles, and prevents replay", async () => {
    const created = await createInvitation(`accept-${suffix}@test.local`);
    const originalToken = created.invitationToken;
    const originalSession = await exchangeStaffInvitationToken(originalToken);

    const updated = await updateStaffInvitationRoles(
      actorId,
      created.invitation.id,
      [roleBId],
      { userAgent: "staff-invitation-integration-test" },
    );
    expect(updated.roles.map(({ role }) => role.id)).toEqual([roleBId]);

    const resent = await resendStaffInvitation(actorId, created.invitation.id);
    expect(resent).not.toHaveProperty("invitationToken");
    expect(resent.invitation).not.toHaveProperty("tokenHash");
    const resentToken = await getQueuedInvitationToken(created.invitation.id);
    expect(resentToken).toMatch(/^[a-f0-9]{64}$/);
    expect(resentToken).not.toBe(originalToken);
    const oldDelivery = await pool.query(
      `SELECT status FROM notification_email_deliveries WHERE "eventRecipientKey" = $1`,
      [`staff-invitation:${created.invitation.id}:${hashRefreshToken(originalToken)}`],
    );
    expect(oldDelivery.rows[0]?.status).toBe("SUPPRESSED");
    await expect(completeStaffInvitation({
      sessionToken: originalSession.sessionToken,
      password: "A-strong-staff-password-2026",
      firstName: "Taylor",
      lastName: "Superseded",
    })).rejects.toMatchObject({ statusCode: 400 });
    const resendExpiry = await pool.query(
      `SELECT "expiresAt" > NOW() AS is_future
       FROM staff_invitations WHERE id = $1`,
      [created.invitation.id],
    );
    expect(resendExpiry.rows[0]?.is_future).toBe(true);

    await expect(
      acceptStaffInvitation({
        token: originalToken,
        password: "A-strong-staff-password-2026",
        firstName: "Taylor",
        lastName: "OldToken",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    const staff = await acceptStaffInvitation({
      token: resentToken,
      password: "A-strong-staff-password-2026",
      firstName: "Taylor",
      lastName: "Staff",
    });
    acceptedStaffIds.push(staff.id);

    expect(staff).toMatchObject({
      email: `accept-${suffix}@test.local`,
      firstName: "Taylor",
      lastName: "Staff",
      status: "ACTIVE",
      roles: [roleBName],
    });

    const persisted = await pool.query(
      `SELECT s.status, s."passwordHash", r.name AS role_name,
              sar."assignedByStaffAccountId", i.status AS invitation_status,
              i."acceptedAt"
       FROM staff_accounts s
       JOIN staff_account_roles sar ON sar."staffAccountId" = s.id
       JOIN roles r ON r.id = sar."roleId"
       JOIN staff_invitations i ON i.id = $2
       WHERE s.id = $1`,
      [staff.id, created.invitation.id],
    );
    expect(persisted.rows).toHaveLength(1);
    expect(persisted.rows[0]).toMatchObject({
      status: "ACTIVE",
      role_name: roleBName,
      assignedByStaffAccountId: actorId,
      invitation_status: "ACCEPTED",
    });
    expect(persisted.rows[0].passwordHash).toBeTruthy();
    expect(persisted.rows[0].acceptedAt).toBeTruthy();

    const acceptanceAudit = await pool.query(
      `SELECT action, "staffAccountId"
       FROM audit_logs
       WHERE entity = 'StaffInvitation' AND "entityId" = $1
         AND action = 'STAFF_INVITATION_ACCEPTED'`,
      [created.invitation.id],
    );
    expect(acceptanceAudit.rows).toEqual([
      { action: "STAFF_INVITATION_ACCEPTED", staffAccountId: staff.id },
    ]);

    await expect(
      acceptStaffInvitation({
        token: resentToken,
        password: "Another-strong-password-2026",
        firstName: "Taylor",
        lastName: "Replay",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });


  it("provisions a delivery-agent profile when a DELIVERY_AGENT invitation is accepted", async () => {
    const deliveryAgentRole = await prisma.role.findUnique({
      where: { name: "DELIVERY_AGENT" },
      select: { id: true },
    });
    if (!deliveryAgentRole) {
      throw new Error("The DELIVERY_AGENT role must exist in shop_db_test");
    }

    const email = `delivery-agent-acceptance-${suffix}@test.local`;
    const created = await createInvitation(email, [deliveryAgentRole.id]);
    const staff = await acceptStaffInvitation({
      token: created.invitationToken,
      password: "A-strong-staff-password-2026",
      firstName: "Delivery",
      lastName: "Agent",
    });
    acceptedStaffIds.push(staff.id);

    expect(staff).toMatchObject({
      email,
      status: "ACTIVE",
      roles: ["DELIVERY_AGENT"],
    });

    const profile = await prisma.deliveryAgentProfile.findUnique({
      where: { staffAccountId: staff.id },
      select: { staffAccountId: true, agentCode: true, availabilityStatus: true },
    });
    expect(profile).toMatchObject({
      staffAccountId: staff.id,
      agentCode: `CCB-AG-${staff.id.replace(/-/g, "").slice(0, 8).toUpperCase()}`,
      availabilityStatus: "OFFLINE",
    });
    expect(await prisma.deliveryAgentProfile.count({
      where: { staffAccountId: staff.id },
    })).toBe(1);
  });

  it("revokes a pending invitation and rejects its token", async () => {
    const created = await createInvitation(`revoke-${suffix}@test.local`);
    const session = await exchangeStaffInvitationToken(created.invitationToken);
    const revoked = await revokeStaffInvitation(actorId, created.invitation.id);

    expect(revoked.status).toBe("REVOKED");
    await expect(completeStaffInvitation({
      sessionToken: session.sessionToken,
      password: "A-strong-staff-password-2026",
      firstName: "Revoked",
      lastName: "Session",
    })).rejects.toMatchObject({ statusCode: 400 });
    expect(revoked.revokedAt).toBeTruthy();

    await expect(
      acceptStaffInvitation({
        token: created.invitationToken,
        password: "A-strong-staff-password-2026",
        firstName: "Revoked",
        lastName: "Invite",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    const audit = await pool.query(
      `SELECT action FROM audit_logs
       WHERE entity = 'StaffInvitation' AND "entityId" = $1
       ORDER BY "createdAt" ASC`,
      [created.invitation.id],
    );
    expect(audit.rows.map(({ action }) => action)).toContain("STAFF_INVITATION_REVOKED");
  });

  it("expires invitations, suppresses queued email, revokes acceptance sessions, and rejects acceptance", async () => {
    const created = await createInvitation(`expired-${suffix}@test.local`);
    const session = await exchangeStaffInvitationToken(created.invitationToken);
    const expiryUpdate = await pool.query(
      `UPDATE staff_invitations
       SET "expiresAt" = NOW() - INTERVAL '1 minute'
       WHERE id = $1
       RETURNING status, "expiresAt", NOW() AS database_now`,
      [created.invitation.id],
    );
    expect(expiryUpdate.rowCount).toBe(1);
    expect(new Date(expiryUpdate.rows[0].expiresAt).getTime()).toBeLessThan(
      new Date(expiryUpdate.rows[0].database_now).getTime(),
    );

    const listed = await listStaffInvitations();
    const storedAfterList = await prisma.staffInvitation.findUnique({
      where: { id: created.invitation.id },
      select: { status: true, updatedAt: true },
    });
    expect(storedAfterList?.status).toBe("EXPIRED");
    const expired = listed.find(({ id }) => id === created.invitation.id);
    expect(expired?.status).toBe("EXPIRED");

    const delivery = await pool.query(
      `SELECT status FROM notification_email_deliveries
       WHERE "eventRecipientKey" LIKE $1`,
      [`staff-invitation:${created.invitation.id}:%`],
    );
    expect(delivery.rows).toHaveLength(1);
    expect(delivery.rows[0]?.status).toBe("SUPPRESSED");

    const acceptanceSession = await pool.query(
      `SELECT "revokedAt" FROM staff_invitation_acceptance_sessions
       WHERE "invitationId" = $1 AND "tokenHash" = $2`,
      [created.invitation.id, hashRefreshToken(session.sessionToken)],
    );
    expect(acceptanceSession.rows).toHaveLength(1);
    expect(acceptanceSession.rows[0]?.revokedAt).toBeTruthy();

    await expect(
      completeStaffInvitation({
        sessionToken: session.sessionToken,
        password: "A-strong-staff-password-2026",
        firstName: "Expired",
        lastName: "Invite",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      acceptStaffInvitation({
        token: created.invitationToken,
        password: "A-strong-staff-password-2026",
        firstName: "Expired",
        lastName: "Invite",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("suppresses expired invitation deliveries before creating a replacement invitation", async () => {
    const email = `replace-expired-${suffix}@test.local`;
    const expiredInvitation = await createInvitation(email);
    const session = await exchangeStaffInvitationToken(expiredInvitation.invitationToken);
    await pool.query(
      `UPDATE staff_invitations
       SET "expiresAt" = NOW() - INTERVAL '1 minute'
       WHERE id = $1`,
      [expiredInvitation.invitation.id],
    );

    const replacement = await createInvitation(email);
    expect(replacement.invitation.status).toBe("PENDING");
    expect(replacement.invitation.id).not.toBe(expiredInvitation.invitation.id);

    const oldInvitation = await pool.query(
      `SELECT status FROM staff_invitations WHERE id = $1`,
      [expiredInvitation.invitation.id],
    );
    expect(oldInvitation.rows[0]?.status).toBe("EXPIRED");

    const oldDelivery = await pool.query(
      `SELECT status FROM notification_email_deliveries
       WHERE "eventRecipientKey" LIKE $1`,
      [`staff-invitation:${expiredInvitation.invitation.id}:%`],
    );
    expect(oldDelivery.rows).toHaveLength(1);
    expect(oldDelivery.rows[0]?.status).toBe("SUPPRESSED");

    const oldSession = await pool.query(
      `SELECT "revokedAt" FROM staff_invitation_acceptance_sessions
       WHERE "invitationId" = $1 AND "tokenHash" = $2`,
      [expiredInvitation.invitation.id, hashRefreshToken(session.sessionToken)],
    );
    expect(oldSession.rows).toHaveLength(1);
    expect(oldSession.rows[0]?.revokedAt).toBeTruthy();
  });

  it("locks the invitation before its acceptance session when resend/revoke is in flight", async () => {
    const created = await createInvitation(`lock-order-${suffix}@test.local`);
    const session = await exchangeStaffInvitationToken(created.invitationToken);
    const blocker = await pool.connect();

    try {
      await blocker.query("BEGIN");
      await blocker.query(
        `SELECT id FROM staff_invitations WHERE id = $1 FOR UPDATE`,
        [created.invitation.id],
      );

      const accepting = completeStaffInvitation({
        sessionToken: session.sessionToken,
        password: "A-strong-staff-password-2026",
        firstName: "Lock",
        lastName: "Ordering",
      }).then(
        (value) => ({ status: "fulfilled" as const, value }),
        (error: unknown) => ({ status: "rejected" as const, error }),
      );

      // Give acceptance time to reach its first contended row lock. With the
      // correct order it waits on the invitation without holding the session.
      await new Promise((resolve) => setTimeout(resolve, 75));
      await blocker.query("SET LOCAL lock_timeout = '500ms'");
      const revoked = await blocker.query(
        `UPDATE staff_invitation_acceptance_sessions
         SET "revokedAt" = NOW(), "updatedAt" = NOW()
         WHERE "invitationId" = $1 AND "tokenHash" = $2
           AND "revokedAt" IS NULL AND "consumedAt" IS NULL`,
        [created.invitation.id, hashRefreshToken(session.sessionToken)],
      );
      expect(revoked.rowCount).toBe(1);
      await blocker.query("COMMIT");

      const outcome = await accepting;
      expect(outcome.status).toBe("rejected");
      if (outcome.status === "fulfilled") {
        acceptedStaffIds.push(outcome.value.id);
        throw new Error("Acceptance unexpectedly succeeded after its session was revoked");
      }
      expect(outcome.error).toMatchObject({ statusCode: 400 });
    } catch (error) {
      await blocker.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      blocker.release();
    }

    const persisted = await pool.query(
      `SELECT status FROM staff_invitations WHERE id = $1`,
      [created.invitation.id],
    );
    expect(persisted.rows[0]?.status).toBe("PENDING");
  });

  it("allows only one concurrent acceptance of the same invitation", async () => {
    const created = await createInvitation(`concurrent-${suffix}@test.local`);
    const session = await exchangeStaffInvitationToken(created.invitationToken);
    const attempts = await Promise.allSettled([
      completeStaffInvitation({
        sessionToken: session.sessionToken,
        password: "A-strong-staff-password-2026",
        firstName: "Concurrent",
        lastName: "Winner",
      }),
      completeStaffInvitation({
        sessionToken: session.sessionToken,
        password: "Another-strong-password-2026",
        firstName: "Concurrent",
        lastName: "Loser",
      }),
    ]);

    const successful = attempts.filter(
      (attempt): attempt is PromiseFulfilledResult<Awaited<ReturnType<typeof acceptStaffInvitation>>> =>
        attempt.status === "fulfilled",
    );
    const rejected = attempts.filter((attempt) => attempt.status === "rejected");
    expect(successful).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    acceptedStaffIds.push(successful[0].value.id);

    const invitation = await pool.query(
      `SELECT status, "acceptedAt" FROM staff_invitations WHERE id = $1`,
      [created.invitation.id],
    );
    expect(invitation.rows[0]).toMatchObject({ status: "ACCEPTED" });
    expect(invitation.rows[0].acceptedAt).toBeTruthy();

    const staffForEmail = await pool.query(
      `SELECT id FROM staff_accounts WHERE email = $1`,
      [`concurrent-${suffix}@test.local`],
    );
    expect(staffForEmail.rows).toHaveLength(1);
  });

  it("does not reactivate a staff account without an assigned role", async () => {
    const staffId = randomUUID();
    auxiliaryStaffIds.push(staffId);
    await pool.query(
      `INSERT INTO staff_accounts
       (id, email, "firstName", "lastName", status, "createdAt", "updatedAt")
       VALUES ($1, $2, 'No', 'Roles', 'SUSPENDED', NOW(), NOW())`,
      [staffId, `no-roles-${suffix}@test.local`],
    );

    await expect(
      updateStaffAccountStatus(actorId, staffId, "ACTIVE"),
    ).rejects.toMatchObject({ statusCode: 409 });

    const persisted = await pool.query(
      `SELECT status FROM staff_accounts WHERE id = $1`,
      [staffId],
    );
    expect(persisted.rows[0]?.status).toBe("SUSPENDED");
  });

  it("rechecks current delegation permissions inside the staff-role transaction", async () => {
    const staffId = auxiliaryStaffIds[0];
    if (!staffId) throw new Error("The no-role staff fixture was not created");

    // Revoke the actor's staff.manage role immediately before the service call.
    await pool.query(
      `DELETE FROM staff_account_roles WHERE "staffAccountId" = $1`,
      [actorId],
    );

    await expect(
      updateStaffAccountRoles(actorId, staffId, [roleAId]),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

});
