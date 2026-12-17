CREATE TABLE "warehouse_delivery_zones" (
  "id" UUID NOT NULL,
  "warehouseId" UUID NOT NULL,
  "zoneId" UUID NOT NULL,
  "priority" INTEGER NOT NULL DEFAULT 100,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "warehouse_delivery_zones_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "warehouse_delivery_zones_warehouseId_zoneId_key" ON "warehouse_delivery_zones"("warehouseId", "zoneId");
CREATE INDEX "warehouse_delivery_zones_zoneId_isActive_priority_idx" ON "warehouse_delivery_zones"("zoneId", "isActive", "priority");
ALTER TABLE "warehouse_delivery_zones"
  ADD CONSTRAINT "warehouse_delivery_zones_warehouseId_fkey"
  FOREIGN KEY ("warehouseId") REFERENCES "warehouses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "warehouse_delivery_zones"
  ADD CONSTRAINT "warehouse_delivery_zones_zoneId_fkey"
  FOREIGN KEY ("zoneId") REFERENCES "delivery_zones"("id") ON DELETE CASCADE ON UPDATE CASCADE;
