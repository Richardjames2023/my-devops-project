-- Add server-side staff session invalidation support.
ALTER TABLE "staff_accounts"
ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0;
