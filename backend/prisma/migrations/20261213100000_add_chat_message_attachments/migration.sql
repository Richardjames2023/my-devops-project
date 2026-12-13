CREATE TABLE "chat_message_attachments" (
    "id" UUID NOT NULL,
    "message_id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "original_name" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "storage_public_id" VARCHAR(255) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_message_attachments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "chat_message_attachments_storage_public_id_key"
    ON "chat_message_attachments"("storage_public_id");

CREATE INDEX "chat_message_attachments_conversation_id_created_at_idx"
    ON "chat_message_attachments"("conversation_id", "created_at");

CREATE INDEX "chat_message_attachments_message_id_idx"
    ON "chat_message_attachments"("message_id");

ALTER TABLE "chat_message_attachments"
    ADD CONSTRAINT "chat_message_attachments_message_id_fkey"
    FOREIGN KEY ("message_id") REFERENCES "chat_messages"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "chat_message_attachments"
    ADD CONSTRAINT "chat_message_attachments_conversation_id_fkey"
    FOREIGN KEY ("conversation_id") REFERENCES "chat_conversations"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
