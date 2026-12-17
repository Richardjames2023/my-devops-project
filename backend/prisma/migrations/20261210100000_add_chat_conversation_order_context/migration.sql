ALTER TABLE "chat_conversations"
  ADD COLUMN "order_id" UUID;

CREATE INDEX "chat_conversations_order_id_idx"
  ON "chat_conversations"("order_id");

ALTER TABLE "chat_conversations"
  ADD CONSTRAINT "chat_conversations_order_id_fkey"
  FOREIGN KEY ("order_id") REFERENCES "orders"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
