-- Phase 3 purchasing lifecycle, supplier terms and invoice reconciliation foundation.
ALTER TYPE "PurchaseOrderStatus" ADD VALUE IF NOT EXISTS 'APPROVED';

ALTER TABLE "suppliers"
  ADD COLUMN "paymentTerms" VARCHAR(240),
  ADD COLUMN "defaultCurrency" VARCHAR(3);

ALTER TABLE "purchase_orders"
  ADD COLUMN "expectedDeliveryDate" TIMESTAMP(3),
  ADD COLUMN "paymentTerms" VARCHAR(240),
  ADD COLUMN "approvedAt" TIMESTAMP(3),
  ADD COLUMN "approvedByStaffAccountId" UUID,
  ADD COLUMN "cancelledAt" TIMESTAMP(3),
  ADD COLUMN "cancellationReason" VARCHAR(500);

CREATE INDEX "purchase_orders_expectedDeliveryDate_idx" ON "purchase_orders"("expectedDeliveryDate");
CREATE INDEX "purchase_orders_approvedByStaffAccountId_idx" ON "purchase_orders"("approvedByStaffAccountId");
