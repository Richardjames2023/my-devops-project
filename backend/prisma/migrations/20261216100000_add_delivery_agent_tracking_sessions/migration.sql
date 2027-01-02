CREATE TABLE "delivery_agent_tracking_sessions" (
    "id" UUID NOT NULL,
    "deliveryAgentAccountId" UUID NOT NULL,
    "deliveryId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "sessionVersion" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "delivery_agent_tracking_sessions_pkey"
        PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "delivery_agent_tracking_sessions_tokenHash_key"
    ON "delivery_agent_tracking_sessions"("tokenHash");

CREATE INDEX "delivery_agent_tracking_sessions_deliveryAgentAccountId_revokedAt_idx"
    ON "delivery_agent_tracking_sessions"("deliveryAgentAccountId", "revokedAt");

CREATE INDEX "delivery_agent_tracking_sessions_deliveryId_revokedAt_idx"
    ON "delivery_agent_tracking_sessions"("deliveryId", "revokedAt");

CREATE INDEX "delivery_agent_tracking_sessions_expiresAt_idx"
    ON "delivery_agent_tracking_sessions"("expiresAt");

ALTER TABLE "delivery_agent_tracking_sessions"
    ADD CONSTRAINT "delivery_agent_tracking_sessions_deliveryAgentAccountId_fkey"
    FOREIGN KEY ("deliveryAgentAccountId")
    REFERENCES "delivery_agent_accounts"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "delivery_agent_tracking_sessions"
    ADD CONSTRAINT "delivery_agent_tracking_sessions_deliveryId_fkey"
    FOREIGN KEY ("deliveryId")
    REFERENCES "deliveries"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
