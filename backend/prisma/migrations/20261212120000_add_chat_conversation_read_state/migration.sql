CREATE TABLE "chat_conversation_read_states" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "staff_account_id" UUID NOT NULL,
    "last_read_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "chat_conversation_read_states_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "chat_conversation_read_states_conversation_id_staff_account_id_key"
    ON "chat_conversation_read_states"("conversation_id", "staff_account_id");

CREATE INDEX "chat_conversation_read_states_staff_account_id_last_read_at_idx"
    ON "chat_conversation_read_states"("staff_account_id", "last_read_at");

ALTER TABLE "chat_conversation_read_states"
    ADD CONSTRAINT "chat_conversation_read_states_conversation_id_fkey"
    FOREIGN KEY ("conversation_id") REFERENCES "chat_conversations"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "chat_conversation_read_states"
    ADD CONSTRAINT "chat_conversation_read_states_staff_account_id_fkey"
    FOREIGN KEY ("staff_account_id") REFERENCES "staff_accounts"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
