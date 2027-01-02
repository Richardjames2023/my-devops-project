-- Rename the storage identifier to reflect a private object key rather than a public URL.
ALTER TABLE "chat_message_attachments"
  RENAME COLUMN "storage_public_id" TO "storage_key";

ALTER TABLE "chat_message_attachments"
  ALTER COLUMN "storage_key" TYPE VARCHAR(512);

ALTER INDEX IF EXISTS "chat_message_attachments_storage_public_id_key"
  RENAME TO "chat_message_attachments_storage_key_key";
