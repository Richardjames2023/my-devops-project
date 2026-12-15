-- External delivery-agent identity foundation.
-- Keep legacy staff links during the coordinated auth/service rollout. The
-- backfill preserves account IDs so existing profile and delivery references
-- can be mapped without losing operational history.
CREATE TABLE "delivery_agent_accounts" (
  "id" UUID NOT NULL,
  "email" TEXT NOT NULL,
  "firstName" TEXT NOT NULL,
  "lastName" TEXT NOT NULL,
  "phone" VARCHAR(30),
  "passwordHash" TEXT,
  "status" VARCHAR(24) NOT NULL DEFAULT 'PENDING_SETUP',
  "emailVerifiedAt" TIMESTAMP(3),
  "sessionVersion" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "delivery_agent_accounts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "delivery_agent_accounts_email_key" ON "delivery_agent_accounts"("email");
CREATE INDEX "delivery_agent_accounts_status_idx" ON "delivery_agent_accounts"("status");

CREATE TABLE "delivery_agent_refresh_tokens" (
  "id" UUID NOT NULL,
  "deliveryAgentAccountId" UUID NOT NULL,
  "familyId" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "delivery_agent_refresh_tokens_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "delivery_agent_refresh_tokens_tokenHash_key" ON "delivery_agent_refresh_tokens"("tokenHash");
CREATE INDEX "delivery_agent_refresh_tokens_deliveryAgentAccountId_idx" ON "delivery_agent_refresh_tokens"("deliveryAgentAccountId");
CREATE INDEX "delivery_agent_refresh_tokens_familyId_revokedAt_idx" ON "delivery_agent_refresh_tokens"("familyId", "revokedAt");
CREATE INDEX "delivery_agent_refresh_tokens_expiresAt_idx" ON "delivery_agent_refresh_tokens"("expiresAt");
ALTER TABLE "delivery_agent_refresh_tokens" ADD CONSTRAINT "delivery_agent_refresh_tokens_deliveryAgentAccountId_fkey"
  FOREIGN KEY ("deliveryAgentAccountId") REFERENCES "delivery_agent_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "delivery_agent_invitations" (
  "id" UUID NOT NULL,
  "email" TEXT NOT NULL,
  "firstName" TEXT NOT NULL,
  "lastName" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "status" VARCHAR(24) NOT NULL DEFAULT 'PENDING',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "acceptedAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "createdByStaffAccountId" UUID,
  CONSTRAINT "delivery_agent_invitations_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "delivery_agent_invitations_tokenHash_key" ON "delivery_agent_invitations"("tokenHash");
CREATE INDEX "delivery_agent_invitations_email_status_idx" ON "delivery_agent_invitations"("email", "status");
CREATE INDEX "delivery_agent_invitations_expiresAt_status_idx" ON "delivery_agent_invitations"("expiresAt", "status");
CREATE INDEX "delivery_agent_invitations_createdByStaffAccountId_idx" ON "delivery_agent_invitations"("createdByStaffAccountId");
ALTER TABLE "delivery_agent_invitations" ADD CONSTRAINT "delivery_agent_invitations_createdByStaffAccountId_fkey"
  FOREIGN KEY ("createdByStaffAccountId") REFERENCES "staff_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "delivery_agent_profiles"
  ADD COLUMN "deliveryAgentAccountId" UUID;
ALTER TABLE "delivery_agent_profiles"
  ALTER COLUMN "staffAccountId" DROP NOT NULL;
ALTER TABLE "deliveries"
  ADD COLUMN "assignedDeliveryAgentAccountId" UUID;

-- Migrate every existing DELIVERY_AGENT staff identity. IDs remain stable.
INSERT INTO "delivery_agent_accounts" (
  "id", "email", "firstName", "lastName", "passwordHash", "status",
  "emailVerifiedAt", "sessionVersion", "createdAt", "updatedAt"
)
SELECT sa."id", sa."email", sa."firstName", sa."lastName", sa."passwordHash",
  CASE WHEN sa."status" = 'ACTIVE' THEN 'ACTIVE' ELSE 'PENDING_SETUP' END,
  sa."emailVerifiedAt", sa."sessionVersion", sa."createdAt", sa."updatedAt"
FROM "staff_accounts" sa
WHERE EXISTS (
  SELECT 1 FROM "staff_account_roles" sar
  JOIN "roles" r ON r."id" = sar."roleId"
  WHERE sar."staffAccountId" = sa."id" AND r."name" = 'DELIVERY_AGENT'
)
ON CONFLICT ("id") DO NOTHING;

UPDATE "delivery_agent_profiles" p
SET "deliveryAgentAccountId" = p."staffAccountId"
WHERE p."staffAccountId" IN (SELECT id FROM "delivery_agent_accounts");

UPDATE "deliveries" d
SET "assignedDeliveryAgentAccountId" = d."assignedStaffAccountId"
WHERE d."assignedStaffAccountId" IN (SELECT id FROM "delivery_agent_accounts");

ALTER TABLE "delivery_agent_profiles"
  ADD CONSTRAINT "delivery_agent_profiles_deliveryAgentAccountId_fkey"
  FOREIGN KEY ("deliveryAgentAccountId") REFERENCES "delivery_agent_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE UNIQUE INDEX "delivery_agent_profiles_deliveryAgentAccountId_key"
  ON "delivery_agent_profiles"("deliveryAgentAccountId");

ALTER TABLE "deliveries"
  ADD CONSTRAINT "deliveries_assignedDeliveryAgentAccountId_fkey"
  FOREIGN KEY ("assignedDeliveryAgentAccountId") REFERENCES "delivery_agent_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "deliveries_assignedDeliveryAgentAccountId_idx"
  ON "deliveries"("assignedDeliveryAgentAccountId");

-- Staff links remain temporarily for rollback and compatibility during the
-- next coordinated service/auth commit. They are not removed in this step.
