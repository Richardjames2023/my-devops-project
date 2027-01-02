CREATE TABLE "inventory_batches" (
  "id" UUID NOT NULL,
  "productVariantId" UUID NOT NULL,
  "sourceReceiptLineId" UUID,
  "batchNumber" VARCHAR(100) NOT NULL,
  "unitCost" DECIMAL(12,2) NOT NULL,
  "isCostEstimated" BOOLEAN NOT NULL DEFAULT false,
  "currency" VARCHAR(3) NOT NULL DEFAULT 'NGN',
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "inventory_batches_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "inventory_batches_sourceReceiptLineId_key" ON "inventory_batches"("sourceReceiptLineId");
CREATE INDEX "inventory_batches_productVariantId_receivedAt_id_idx" ON "inventory_batches"("productVariantId","receivedAt","id");
ALTER TABLE "inventory_batches" ADD CONSTRAINT "inventory_batches_productVariantId_fkey"
  FOREIGN KEY ("productVariantId") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "inventory_batches" ADD CONSTRAINT "inventory_batches_sourceReceiptLineId_fkey"
  FOREIGN KEY ("sourceReceiptLineId") REFERENCES "goods_receipt_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "inventory_batch_location_balances" (
  "id" UUID NOT NULL,
  "batchId" UUID NOT NULL,
  "locationId" UUID NOT NULL,
  "quantity" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "inventory_batch_location_balances_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "inventory_batch_location_balances_batchId_locationId_key" ON "inventory_batch_location_balances"("batchId","locationId");
CREATE INDEX "inventory_batch_location_balances_locationId_batchId_idx" ON "inventory_batch_location_balances"("locationId","batchId");
ALTER TABLE "inventory_batch_location_balances" ADD CONSTRAINT "inventory_batch_location_balances_batchId_fkey"
  FOREIGN KEY ("batchId") REFERENCES "inventory_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "inventory_batch_location_balances" ADD CONSTRAINT "inventory_batch_location_balances_locationId_fkey"
  FOREIGN KEY ("locationId") REFERENCES "warehouse_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "package_item_pick_batches" (
  "id" UUID NOT NULL,
  "pickId" UUID NOT NULL,
  "batchId" UUID NOT NULL,
  "quantity" INTEGER NOT NULL,
  "unitCost" DECIMAL(12,2) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "package_item_pick_batches_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "package_item_pick_batches_batchId_createdAt_idx" ON "package_item_pick_batches"("batchId","createdAt");
ALTER TABLE "package_item_pick_batches" ADD CONSTRAINT "package_item_pick_batches_pickId_fkey"
  FOREIGN KEY ("pickId") REFERENCES "package_item_picks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "package_item_pick_batches" ADD CONSTRAINT "package_item_pick_batches_batchId_fkey"
  FOREIGN KEY ("batchId") REFERENCES "inventory_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "inventory_batch_location_balances"
  ADD CONSTRAINT "inventory_batch_location_balances_quantity_check" CHECK ("quantity" >= 0);
ALTER TABLE "package_item_pick_batches"
  ADD CONSTRAINT "package_item_pick_batches_quantity_check" CHECK ("quantity" > 0);

-- Preserve existing sellable location quantities in an explicit opening cost layer.
INSERT INTO "inventory_batches" ("id","productVariantId","batchNumber","unitCost","isCostEstimated","currency","receivedAt","createdAt")
SELECT gen_random_uuid(), b."productVariantId", 'LEGACY-OPENING-' || pv."sku",
       COALESCE(pv."costPrice", 0), (pv."costPrice" IS NULL), 'NGN', MIN(b."createdAt"), CURRENT_TIMESTAMP
FROM "inventory_location_balances" b
JOIN "warehouse_locations" l ON l.id=b."locationId" AND l.type='STORAGE'
JOIN "product_variants" pv ON pv.id=b."productVariantId"
WHERE b.quantity > 0
GROUP BY b."productVariantId", pv."sku", pv."costPrice";

INSERT INTO "inventory_batch_location_balances" ("id","batchId","locationId","quantity","createdAt","updatedAt")
SELECT gen_random_uuid(), batch.id, b."locationId", b.quantity, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "inventory_location_balances" b
JOIN "warehouse_locations" l ON l.id=b."locationId" AND l.type='STORAGE'
JOIN "inventory_batches" batch ON batch."productVariantId"=b."productVariantId"
  AND batch."batchNumber"='LEGACY-OPENING-' || (
    SELECT pv."sku" FROM "product_variants" pv WHERE pv.id=b."productVariantId"
  )
WHERE b.quantity > 0;
