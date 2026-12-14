ALTER TABLE "inventory_stocktake_lines"
  DROP CONSTRAINT IF EXISTS "inventory_stocktake_lines_stocktakeId_locationId_productVariantId_key";

ALTER TABLE "inventory_stocktake_lines"
  ADD COLUMN "batchId" UUID,
  ADD COLUMN "countedSerialNumbers" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "inventory_stocktake_lines"
  ADD CONSTRAINT "inventory_stocktake_lines_batchId_fkey"
  FOREIGN KEY ("batchId") REFERENCES "inventory_batches"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE UNIQUE INDEX "inventory_stocktake_lines_unbatched_key"
  ON "inventory_stocktake_lines"("stocktakeId","locationId","productVariantId")
  WHERE "batchId" IS NULL;

CREATE UNIQUE INDEX "inventory_stocktake_lines_batched_key"
  ON "inventory_stocktake_lines"("stocktakeId","locationId","productVariantId","batchId")
  WHERE "batchId" IS NOT NULL;

CREATE INDEX "inventory_stocktake_lines_batchId_idx"
  ON "inventory_stocktake_lines"("batchId");
