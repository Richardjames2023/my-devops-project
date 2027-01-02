ALTER TABLE "categories"
  ADD COLUMN "requiresBatchTracking" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "requiresExpiryTracking" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "goods_receipt_lines"
  ADD COLUMN "batchNumber" VARCHAR(100),
  ADD COLUMN "expiryDate" TIMESTAMP(3);

ALTER TABLE "inventory_batches"
  ADD COLUMN "expiryDate" TIMESTAMP(3);

CREATE INDEX "inventory_batches_expiryDate_idx"
  ON "inventory_batches"("expiryDate");
