CREATE TYPE "QuarantineDispositionType" AS ENUM ('RELEASE','WRITE_OFF');
CREATE TABLE "quarantine_dispositions" (
 "id" UUID NOT NULL,
 "reference" VARCHAR(80) NOT NULL,
 "productVariantId" UUID NOT NULL,
 "warehouseId" UUID NOT NULL,
 "quarantineLocationId" UUID NOT NULL,
 "destinationLocationId" UUID,
 "type" "QuarantineDispositionType" NOT NULL,
 "quantity" INTEGER NOT NULL,
 "reason" VARCHAR(500) NOT NULL,
 "idempotencyKey" VARCHAR(120) NOT NULL,
 "createdByStaffAccountId" UUID NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "quarantine_dispositions_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "quarantine_dispositions_productVariantId_fkey" FOREIGN KEY ("productVariantId") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "quarantine_dispositions_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "quarantine_dispositions_quarantineLocationId_fkey" FOREIGN KEY ("quarantineLocationId") REFERENCES "warehouse_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "quarantine_dispositions_destinationLocationId_fkey" FOREIGN KEY ("destinationLocationId") REFERENCES "warehouse_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "quarantine_dispositions_createdByStaffAccountId_fkey" FOREIGN KEY ("createdByStaffAccountId") REFERENCES "staff_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "quarantine_dispositions_reference_key" ON "quarantine_dispositions"("reference");
CREATE UNIQUE INDEX "quarantine_dispositions_idempotencyKey_key" ON "quarantine_dispositions"("idempotencyKey");
CREATE INDEX "quarantine_dispositions_warehouseId_createdAt_idx" ON "quarantine_dispositions"("warehouseId","createdAt");
CREATE INDEX "quarantine_dispositions_productVariantId_createdAt_idx" ON "quarantine_dispositions"("productVariantId","createdAt");
