ALTER TABLE "chat_conversations"
  ADD COLUMN "customer_last_activity_at" TIMESTAMPTZ(6),
  ADD COLUMN "follow_up_prompted_at" TIMESTAMPTZ(6),
  ADD COLUMN "resolution_confirmed_at" TIMESTAMPTZ(6),
  ADD COLUMN "handover_summary" TEXT;

CREATE TABLE "chat_customer_presence" (
  "id" UUID NOT NULL,
  "conversation_id" UUID NOT NULL,
  "connection_id" VARCHAR(120) NOT NULL,
  "connected_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "last_seen_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "last_activity_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "disconnected_at" TIMESTAMPTZ(6),
  CONSTRAINT "chat_customer_presence_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "chat_customer_presence_conversation_id_connection_id_key"
  ON "chat_customer_presence"("conversation_id", "connection_id");
CREATE INDEX "chat_customer_presence_conversation_id_disconnected_at_last_seen_at_idx"
  ON "chat_customer_presence"("conversation_id", "disconnected_at", "last_seen_at");
ALTER TABLE "chat_customer_presence"
  ADD CONSTRAINT "chat_customer_presence_conversation_id_fkey"
  FOREIGN KEY ("conversation_id") REFERENCES "chat_conversations"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
