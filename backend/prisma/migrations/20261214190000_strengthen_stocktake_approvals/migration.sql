ALTER TABLE "inventory_stocktakes"
  ADD COLUMN "approvedByStaffAccountId" UUID;

CREATE INDEX "inventory_stocktakes_approvedByStaffAccountId_idx"
  ON "inventory_stocktakes"("approvedByStaffAccountId");

ALTER TABLE "inventory_stocktakes"
  ADD CONSTRAINT "inventory_stocktakes_approvedByStaffAccountId_fkey"
  FOREIGN KEY ("approvedByStaffAccountId") REFERENCES "staff_accounts"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
