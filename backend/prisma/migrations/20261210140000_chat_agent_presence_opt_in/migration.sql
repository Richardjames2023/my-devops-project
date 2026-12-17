-- Presence is opt-in: existing agents must explicitly choose Available.
ALTER TABLE "chat_agent_presence"
  ALTER COLUMN "status" SET DEFAULT 'AWAY';

UPDATE "chat_agent_presence"
SET "status" = 'AWAY', "updated_at" = CURRENT_TIMESTAMP;
