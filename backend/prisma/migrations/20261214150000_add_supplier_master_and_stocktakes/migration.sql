CREATE TYPE "InventoryStocktakeStatus" AS ENUM (
  'DRAFT',
  'COUNTING',
  'SUBMITTED',
  'APPROVED',
  'COMPLETED',
  'CANCELLED'
);

CREATE TABLE "suppliers" (
  "id" UUID NOT NULL,
  "code" VARCHAR(40) NOT NULL,
  "name" VARCHAR(180) NOT NULL,
  "email" VARCHAR(254),
  "phone" VARCHAR(40),
  "contactName" VARCHAR(160),
  "address" VARCHAR(500),
  "city" VARCHAR(120),
  "state" VARCHAR(120),
  "notes" VARCHAR(1000),
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "suppliers_code_key" ON "suppliers"("code");
CREATE INDEX "suppliers_isActive_name_idx" ON "suppliers"("isActive", "name");
CREATE INDEX "suppliers_email_idx" ON "suppliers"("email");

ALTER TABLE "purchase_orders" ADD COLUMN "supplierId" UUID;
CREATE INDEX "purchase_orders_supplierId_idx" ON "purchase_orders"("supplierId");
ALTER TABLE "purchase_orders"
  ADD CONSTRAINT "purchase_orders_supplierId_fkey"
  FOREIGN KEY ("supplierId") REFERENCES "suppliers"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "inventory_stocktakes" (
  "id" UUID NOT NULL,
  "reference" VARCHAR(80) NOT NULL,
  "warehouseId" UUID NOT NULL,
  "status" "InventoryStocktakeStatus" NOT NULL DEFAULT 'DRAFT',
  "notes" VARCHAR(1000),
  "createdByStaffAccountId" UUID NOT NULL,
  "submittedAt" TIMESTAMP(3),
  "approvedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "inventory_stocktakes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "inventory_stocktakes_reference_key" ON "inventory_stocktakes"("reference");
CREATE INDEX "inventory_stocktakes_warehouseId_status_createdAt_idx"
  ON "inventory_stocktakes"("warehouseId", "status", "createdAt");
ALTER TABLE "inventory_stocktakes"
  ADD CONSTRAINT "inventory_stocktakes_warehouseId_fkey"
  FOREIGN KEY ("warehouseId") REFERENCES "warehouses"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "inventory_stocktake_lines" (
  "id" UUID NOT NULL,
  "stocktakeId" UUID NOT NULL,
  "locationId" UUID NOT NULL,
  "productVariantId" UUID NOT NULL,
  "expectedQuantity" INTEGER NOT NULL,
  "countedQuantity" INTEGER,
  "variance" INTEGER,
  "countedByStaffId" UUID,
  "countedAt" TIMESTAMP(3),
  "notes" VARCHAR(500),
  CONSTRAINT "inventory_stocktake_lines_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "inventory_stocktake_lines_stocktakeId_locationId_productVariantId_key"
  ON "inventory_stocktake_lines"("stocktakeId", "locationId", "productVariantId");
CREATE INDEX "inventory_stocktake_lines_locationId_productVariantId_idx"
  ON "inventory_stocktake_lines"("locationId", "productVariantId");
ALTER TABLE "inventory_stocktake_lines"
  ADD CONSTRAINT "inventory_stocktake_lines_stocktakeId_fkey"
  FOREIGN KEY ("stocktakeId") REFERENCES "inventory_stocktakes"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "inventory_stocktake_lines"
  ADD CONSTRAINT "inventory_stocktake_lines_locationId_fkey"
  FOREIGN KEY ("locationId") REFERENCES "warehouse_locations"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "inventory_stocktake_lines"
  ADD CONSTRAINT "inventory_stocktake_lines_productVariantId_fkey"
  FOREIGN KEY ("productVariantId") REFERENCES "product_variants"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
