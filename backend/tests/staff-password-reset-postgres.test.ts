import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashRefreshToken } from "../src/common/utils/refreshToken";

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) throw new Error("TEST_DATABASE_URL is required");
const parsedUrl = new URL(databaseUrl);
if (parsedUrl.pathname !== "/shop_db_test") {
  throw new Error("Safety check failed: staff password reset tests may only use shop_db_test");
}
process.env.DATABASE_URL = databaseUrl;
process.env.STAFF_PASSWORD_RESET_URL = "https://admin.test.local";

const pool = new Pool({ connectionString: databaseUrl, max: 2 });
const { resetStaffPassword, requestStaffPasswordReset, disconnectDatabase } = await import(
  "../src/modules/staff/staff.service"
).then(async (service) => {
  const database = await import("../src/infrastructure/prisma/client");
  return {
    resetStaffPassword: service.resetStaffPassword,
    requestStaffPasswordReset: service.requestStaffPasswordReset,
    disconnectDatabase: database.disconnectDatabase,
  };
});

describe("PostgreSQL staff password reset", () => {
  beforeAll(async () => {
    const result = await pool.query("SELECT current_database() AS name");
    if (result.rows[0]?.name !== "shop_db_test") {
      throw new Error("Safety check failed: connected to the wrong database");
    }
  });

  afterAll(async () => {
    await disconnectDatabase();
    await pool.end();
  });

  it("queues a generic staff reset email without exposing the token in the URL query", async () => {
    const staffId = randomUUID();
    const email = `staff-reset-request-${staffId}@test.local`;
    await pool.query(
      `INSERT INTO staff_accounts
       (id, email, "firstName", "lastName", "passwordHash", status, "emailVerifiedAt", "createdAt", "updatedAt")
       VALUES ($1, $2, 'Reset', 'Request', 'existing-password-hash', 'ACTIVE', NOW(), NOW(), NOW())`,
      [staffId, email],
    );
    try {
      await expect(requestStaffPasswordReset("missing-staff@test.local")).resolves.toBeUndefined();
      const requestStartedAt = Date.now();
      await requestStaffPasswordReset(email);
      const tokenRows = await pool.query(
        `SELECT "tokenHash", "expiresAt" FROM staff_password_reset_tokens WHERE "staffAccountId" = $1`,
        [staffId],
      );
      expect(tokenRows.rows).toHaveLength(1);
      expect(tokenRows.rows[0].expiresAt.getTime()).toBeGreaterThan(requestStartedAt);
      const deliveries = await pool.query(
        `SELECT "templateKey", "templateData", status FROM notification_email_deliveries WHERE "recipientEmail" = $1`,
        [email],
      );
      expect(deliveries.rows).toHaveLength(1);
      expect(deliveries.rows[0].templateKey).toBe("staff.password-reset");
      expect(deliveries.rows[0].status).toBe("QUEUED");
      expect(deliveries.rows[0].templateData.actionUrl).toContain("/reset-password#token=");
      expect(deliveries.rows[0].templateData.actionUrl).not.toContain("?token=");
    } finally {
      await pool.query(`DELETE FROM notification_email_deliveries WHERE "recipientEmail" = $1`, [email]);
      await pool.query("DELETE FROM staff_accounts WHERE id = $1", [staffId]);
    }
  });

  it("consumes the reset token once, changes the password, and revokes every staff session", async () => {
    const staffId = randomUUID();
    const resetToken = randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, "");
    const refreshTokenHash = hashRefreshToken(randomUUID() + randomUUID());
    const resetTokenHash = hashRefreshToken(resetToken);
    const resetTokenId = randomUUID();
    const refreshTokenId = randomUUID();

    await pool.query(
      `INSERT INTO staff_accounts
       (id, email, "firstName", "lastName", "passwordHash", status, "emailVerifiedAt", "createdAt", "updatedAt")
       VALUES ($1, $2, 'Reset', 'Tester', 'old-password-hash', 'ACTIVE', NOW(), NOW(), NOW())`,
      [staffId, `staff-reset-${staffId}@test.local`],
    );
    await pool.query(
      `INSERT INTO staff_password_reset_tokens
       (id, "staffAccountId", "tokenHash", "expiresAt", "createdAt")
       VALUES ($1, $2, $3, NOW() + INTERVAL '1 hour', NOW())`,
      [resetTokenId, staffId, resetTokenHash],
    );
    await pool.query(
      `INSERT INTO staff_refresh_tokens
       (id, "staffAccountId", "familyId", "tokenHash", "expiresAt", "createdAt")
       VALUES ($1, $2, $3, $4, NOW() + INTERVAL '30 days', NOW())`,
      [refreshTokenId, staffId, randomUUID(), refreshTokenHash],
    );

    try {
      await resetStaffPassword({ token: resetToken, newPassword: "A-secure-staff-password-2026" });

      const account = await pool.query(
        `SELECT "passwordHash", "sessionVersion" FROM staff_accounts WHERE id = $1`,
        [staffId],
      );
      expect(account.rows[0].sessionVersion).toBe(1);
      expect(account.rows[0].passwordHash).not.toBe("old-password-hash");

      const reset = await pool.query(
        `SELECT "consumedAt" FROM staff_password_reset_tokens WHERE id = $1`,
        [resetTokenId],
      );
      expect(reset.rows[0].consumedAt).not.toBeNull();

      const refresh = await pool.query(
        `SELECT "revokedAt" FROM staff_refresh_tokens WHERE id = $1`,
        [refreshTokenId],
      );
      expect(refresh.rows[0].revokedAt).not.toBeNull();

      await expect(
        resetStaffPassword({ token: resetToken, newPassword: "Another-secure-password-2026" }),
      ).rejects.toMatchObject({ statusCode: 400 });
    } finally {
      await pool.query("DELETE FROM staff_accounts WHERE id = $1", [staffId]);
    }
  });
});
