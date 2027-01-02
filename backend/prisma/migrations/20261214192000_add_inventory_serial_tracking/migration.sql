CREATE TYPE "InventorySerialStatus" AS ENUM ('RECEIVING','AVAILABLE','QUARANTINED','PICKED','SOLD','WRITTEN_OFF');

ALTER TABLE "categories"
  ADD COLUMN "requiresSerialTracking" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "inventory_serial_units" (
  "id" UUID NOT NULL,
  "serialNumber" VARCHAR(120) NOT NULL,
  "productVariantId" UUID NOT NULL,
  "goodsReceiptLineId" UUID NOT NULL,
  "batchId" UUID,
  "locationId" UUID,
  "packageItemPickId" UUID,
  "status" "InventorySerialStatus" NOT NULL DEFAULT 'RECEIVING',
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "inventory_serial_units_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "inventory_serial_units_productVariantId_fkey" FOREIGN KEY ("productVariantId") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "inventory_serial_units_goodsReceiptLineId_fkey" FOREIGN KEY ("goodsReceiptLineId") REFERENCES "goods_receipt_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "inventory_serial_units_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "inventory_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "inventory_serial_units_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "warehouse_locations"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "inventory_serial_units_packageItemPickId_fkey" FOREIGN KEY ("packageItemPickId") REFERENCES "package_item_picks"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "inventory_serial_units_serialNumber_key" ON "inventory_serial_units"("serialNumber");
CREATE INDEX "inventory_serial_units_productVariantId_status_locationId_idx" ON "inventory_serial_units"("productVariantId","status","locationId");
CREATE INDEX "inventory_serial_units_goodsReceiptLineId_status_idx" ON "inventory_serial_units"("goodsReceiptLineId","status");
CREATE INDEX "inventory_serial_units_batchId_idx" ON "inventory_serial_units"("batchId");
