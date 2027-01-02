CREATE TYPE "ChatAgentPresenceStatus" AS ENUM ('AVAILABLE', 'BUSY', 'AWAY');

CREATE TABLE "chat_agent_presence" (
  "id" UUID NOT NULL,
  "staff_account_id" UUID NOT NULL,
  "status" "ChatAgentPresenceStatus" NOT NULL DEFAULT 'AVAILABLE',
  "max_concurrent_conversations" INTEGER NOT NULL DEFAULT 3,
  "last_seen_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "chat_agent_presence_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "chat_agent_presence_staff_account_id_key"
  ON "chat_agent_presence"("staff_account_id");
CREATE INDEX "chat_agent_presence_status_last_seen_at_idx"
  ON "chat_agent_presence"("status", "last_seen_at");

ALTER TABLE "chat_agent_presence"
  ADD CONSTRAINT "chat_agent_presence_staff_account_id_fkey"
  FOREIGN KEY ("staff_account_id") REFERENCES "staff_accounts"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
