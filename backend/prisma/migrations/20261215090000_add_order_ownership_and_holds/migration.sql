ALTER TABLE "orders"
  ADD COLUMN "assignedStaffAccountId" UUID,
  ADD COLUMN "heldAt" TIMESTAMP(3),
  ADD COLUMN "holdReason" TEXT;

CREATE INDEX "orders_assignedStaffAccountId_idx" ON "orders"("assignedStaffAccountId");
CREATE INDEX "orders_heldAt_idx" ON "orders"("heldAt");

ALTER TABLE "orders"
  ADD CONSTRAINT "orders_assignedStaffAccountId_fkey"
  FOREIGN KEY ("assignedStaffAccountId") REFERENCES "staff_accounts"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
