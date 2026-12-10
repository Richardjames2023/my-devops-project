CREATE TABLE "staff_password_reset_tokens" (
  "id" UUID NOT NULL,
  "staffAccountId" UUID NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "consumedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "staff_password_reset_tokens_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "staff_password_reset_tokens_tokenHash_key"
ON "staff_password_reset_tokens"("tokenHash");

CREATE INDEX "staff_password_reset_tokens_staffAccountId_expiresAt_idx"
ON "staff_password_reset_tokens"("staffAccountId", "expiresAt");

ALTER TABLE "staff_password_reset_tokens"
ADD CONSTRAINT "staff_password_reset_tokens_staffAccountId_fkey"
FOREIGN KEY ("staffAccountId") REFERENCES "staff_accounts"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
