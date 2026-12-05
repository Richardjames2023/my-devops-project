CREATE TYPE "WarehouseLocationType" AS ENUM ('RECEIVING', 'STORAGE', 'QUARANTINE');
CREATE TYPE "GoodsInspectionStatus" AS ENUM ('PENDING', 'PARTIAL', 'PASSED', 'PARTIALLY_ACCEPTED', 'FAILED');
CREATE TYPE "PutawayTaskStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'PARTIALLY_COMPLETED', 'COMPLETED', 'CANCELLED');

CREATE TABLE "warehouses" (
  "id" UUID NOT NULL,
  "code" VARCHAR(40) NOT NULL,
  "name" VARCHAR(160) NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "warehouses_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "warehouses_code_key" ON "warehouses"("code");
CREATE INDEX "warehouses_isActive_name_idx" ON "warehouses"("isActive", "name");

CREATE TABLE "warehouse_locations" (
  "id" UUID NOT NULL,
  "warehouseId" UUID NOT NULL,
  "parentId" UUID,
  "code" VARCHAR(80) NOT NULL,
  "name" VARCHAR(160) NOT NULL,
  "type" "WarehouseLocationType" NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "warehouse_locations_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "warehouse_locations_warehouseId_code_key" ON "warehouse_locations"("warehouseId", "code");
CREATE INDEX "warehouse_locations_warehouseId_type_isActive_idx" ON "warehouse_locations"("warehouseId", "type", "isActive");
CREATE INDEX "warehouse_locations_parentId_idx" ON "warehouse_locations"("parentId");

CREATE TABLE "inventory_location_balances" (
  "id" UUID NOT NULL,
  "locationId" UUID NOT NULL,
  "productVariantId" UUID NOT NULL,
  "quantity" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "inventory_location_balances_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "inventory_location_balances_quantity_check" CHECK ("quantity" >= 0)
);
CREATE UNIQUE INDEX "inventory_location_balances_locationId_productVariantId_key" ON "inventory_location_balances"("locationId", "productVariantId");
CREATE INDEX "inventory_location_balances_productVariantId_idx" ON "inventory_location_balances"("productVariantId");

CREATE TABLE "goods_inspections" (
  "id" UUID NOT NULL,
  "reference" VARCHAR(80) NOT NULL,
  "goodsReceiptId" UUID NOT NULL,
  "inspectedByStaffAccountId" UUID NOT NULL,
  "idempotencyKey" VARCHAR(120) NOT NULL,
  "notes" VARCHAR(1000),
  "inspectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "goods_inspections_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "goods_inspections_reference_key" ON "goods_inspections"("reference");
CREATE UNIQUE INDEX "goods_inspections_idempotencyKey_key" ON "goods_inspections"("idempotencyKey");
CREATE INDEX "goods_inspections_goodsReceiptId_inspectedAt_idx" ON "goods_inspections"("goodsReceiptId", "inspectedAt");
CREATE INDEX "goods_inspections_inspectedByStaffAccountId_inspectedAt_idx" ON "goods_inspections"("inspectedByStaffAccountId", "inspectedAt");

CREATE TABLE "goods_inspection_lines" (
  "id" UUID NOT NULL,
  "goodsInspectionId" UUID NOT NULL,
  "goodsReceiptLineId" UUID NOT NULL,
  "inspectedQuantity" INTEGER NOT NULL,
  "acceptedQuantity" INTEGER NOT NULL,
  "rejectedQuantity" INTEGER NOT NULL,
  "reason" VARCHAR(500),
  CONSTRAINT "goods_inspection_lines_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "goods_inspection_lines_quantities_check" CHECK ("inspectedQuantity" > 0 AND "acceptedQuantity" >= 0 AND "rejectedQuantity" >= 0 AND "acceptedQuantity" + "rejectedQuantity" = "inspectedQuantity"),
  CONSTRAINT "goods_inspection_lines_rejection_reason_check" CHECK ("rejectedQuantity" = 0 OR length(trim("reason")) > 0)
);
CREATE UNIQUE INDEX "goods_inspection_lines_goodsInspectionId_goodsReceiptLineId_key" ON "goods_inspection_lines"("goodsInspectionId", "goodsReceiptLineId");
CREATE INDEX "goods_inspection_lines_goodsReceiptLineId_idx" ON "goods_inspection_lines"("goodsReceiptLineId");

CREATE TABLE "putaway_tasks" (
  "id" UUID NOT NULL,
  "reference" VARCHAR(80) NOT NULL,
  "goodsReceiptLineId" UUID NOT NULL,
  "warehouseId" UUID NOT NULL,
  "sourceLocationId" UUID NOT NULL,
  "eligibleQuantity" INTEGER NOT NULL,
  "movedQuantity" INTEGER NOT NULL DEFAULT 0,
  "status" "PutawayTaskStatus" NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "putaway_tasks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "putaway_tasks_quantities_check" CHECK ("eligibleQuantity" > 0 AND "movedQuantity" >= 0 AND "movedQuantity" <= "eligibleQuantity")
);
CREATE UNIQUE INDEX "putaway_tasks_reference_key" ON "putaway_tasks"("reference");
CREATE INDEX "putaway_tasks_status_createdAt_idx" ON "putaway_tasks"("status", "createdAt");
CREATE INDEX "putaway_tasks_warehouseId_status_idx" ON "putaway_tasks"("warehouseId", "status");
CREATE INDEX "putaway_tasks_goodsReceiptLineId_idx" ON "putaway_tasks"("goodsReceiptLineId");

CREATE TABLE "putaway_movements" (
  "id" UUID NOT NULL,
  "putawayTaskId" UUID NOT NULL,
  "sourceLocationId" UUID NOT NULL,
  "destinationLocationId" UUID NOT NULL,
  "movedByStaffAccountId" UUID NOT NULL,
  "quantity" INTEGER NOT NULL,
  "idempotencyKey" VARCHAR(120) NOT NULL,
  "movedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "putaway_movements_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "putaway_movements_quantity_check" CHECK ("quantity" > 0),
  CONSTRAINT "putaway_movements_distinct_locations_check" CHECK ("sourceLocationId" <> "destinationLocationId")
);
CREATE UNIQUE INDEX "putaway_movements_idempotencyKey_key" ON "putaway_movements"("idempotencyKey");
CREATE INDEX "putaway_movements_putawayTaskId_movedAt_idx" ON "putaway_movements"("putawayTaskId", "movedAt");
CREATE INDEX "putaway_movements_destinationLocationId_movedAt_idx" ON "putaway_movements"("destinationLocationId", "movedAt");

ALTER TABLE "goods_receipts" ADD COLUMN "warehouseId" UUID;
ALTER TABLE "goods_receipts" ADD COLUMN "receivingLocationId" UUID;

ALTER TABLE "warehouses" ADD CONSTRAINT "warehouses_code_nonempty_check" CHECK (length(trim("code")) > 0);
ALTER TABLE "warehouse_locations" ADD CONSTRAINT "warehouse_locations_code_nonempty_check" CHECK (length(trim("code")) > 0);
ALTER TABLE "warehouse_locations" ADD CONSTRAINT "warehouse_locations_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "warehouse_locations" ADD CONSTRAINT "warehouse_locations_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "warehouse_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "inventory_location_balances" ADD CONSTRAINT "inventory_location_balances_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "warehouse_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "inventory_location_balances" ADD CONSTRAINT "inventory_location_balances_productVariantId_fkey" FOREIGN KEY ("productVariantId") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_receivingLocationId_fkey" FOREIGN KEY ("receivingLocationId") REFERENCES "warehouse_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "goods_inspections" ADD CONSTRAINT "goods_inspections_goodsReceiptId_fkey" FOREIGN KEY ("goodsReceiptId") REFERENCES "goods_receipts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "goods_inspections" ADD CONSTRAINT "goods_inspections_inspectedByStaffAccountId_fkey" FOREIGN KEY ("inspectedByStaffAccountId") REFERENCES "staff_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "goods_inspection_lines" ADD CONSTRAINT "goods_inspection_lines_goodsInspectionId_fkey" FOREIGN KEY ("goodsInspectionId") REFERENCES "goods_inspections"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "goods_inspection_lines" ADD CONSTRAINT "goods_inspection_lines_goodsReceiptLineId_fkey" FOREIGN KEY ("goodsReceiptLineId") REFERENCES "goods_receipt_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "putaway_tasks" ADD CONSTRAINT "putaway_tasks_goodsReceiptLineId_fkey" FOREIGN KEY ("goodsReceiptLineId") REFERENCES "goods_receipt_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "putaway_tasks" ADD CONSTRAINT "putaway_tasks_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "putaway_tasks" ADD CONSTRAINT "putaway_tasks_sourceLocationId_fkey" FOREIGN KEY ("sourceLocationId") REFERENCES "warehouse_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "putaway_movements" ADD CONSTRAINT "putaway_movements_putawayTaskId_fkey" FOREIGN KEY ("putawayTaskId") REFERENCES "putaway_tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "putaway_movements" ADD CONSTRAINT "putaway_movements_sourceLocationId_fkey" FOREIGN KEY ("sourceLocationId") REFERENCES "warehouse_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "putaway_movements" ADD CONSTRAINT "putaway_movements_destinationLocationId_fkey" FOREIGN KEY ("destinationLocationId") REFERENCES "warehouse_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "putaway_movements" ADD CONSTRAINT "putaway_movements_movedByStaffAccountId_fkey" FOREIGN KEY ("movedByStaffAccountId") REFERENCES "staff_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "goods_receipt_lines" ADD COLUMN "inspectionStatus" "GoodsInspectionStatus" NOT NULL DEFAULT 'PENDING';

ALTER TYPE "StockMovementType" ADD VALUE 'STAGED';

ALTER TABLE "goods_receipts" ADD COLUMN "quarantineLocationId" UUID;
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_quarantineLocationId_fkey" FOREIGN KEY ("quarantineLocationId") REFERENCES "warehouse_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
