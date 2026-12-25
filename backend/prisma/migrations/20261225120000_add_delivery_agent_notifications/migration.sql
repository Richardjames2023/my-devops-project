ALTER TYPE "NotificationRecipientType" ADD VALUE 'DELIVERY_AGENT';

ALTER TABLE "notifications"
  ADD COLUMN "deliveryAgentAccountId" UUID;

ALTER TABLE "notifications"
  DROP CONSTRAINT "notifications_exactly_one_recipient_check";

ALTER TABLE "notifications"
  ADD CONSTRAINT "notifications_exactly_one_recipient_check" CHECK (
    ("recipientType" = 'CUSTOMER' AND "customerUserId" IS NOT NULL AND "staffAccountId" IS NULL AND "deliveryAgentAccountId" IS NULL)
    OR
    ("recipientType" = 'STAFF' AND "staffAccountId" IS NOT NULL AND "customerUserId" IS NULL AND "deliveryAgentAccountId" IS NULL)
    OR
    ("recipientType" = 'DELIVERY_AGENT' AND "deliveryAgentAccountId" IS NOT NULL AND "customerUserId" IS NULL AND "staffAccountId" IS NULL)
  );

ALTER TABLE "notifications"
  ADD CONSTRAINT "notifications_deliveryAgentAccountId_fkey"
  FOREIGN KEY ("deliveryAgentAccountId") REFERENCES "delivery_agent_accounts"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX "notifications_deliveryAgentAccountId_createdAt_idx"
  ON "notifications"("deliveryAgentAccountId", "createdAt");
CREATE INDEX "notifications_deliveryAgentAccountId_readAt_createdAt_idx"
  ON "notifications"("deliveryAgentAccountId", "readAt", "createdAt");

CREATE UNIQUE INDEX "notifications_outboxEventId_deliveryAgentAccountId_key"
  ON "notifications"("outboxEventId", "deliveryAgentAccountId")
  WHERE "deliveryAgentAccountId" IS NOT NULL;
