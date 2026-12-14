CREATE TYPE "InventoryTransferStatus" AS ENUM ('DRAFT','IN_TRANSIT','RECEIVED','CANCELLED');
CREATE TABLE "warehouse_staff_assignments" (
"id" UUID PRIMARY KEY,"warehouseId" UUID NOT NULL,"staffAccountId" UUID NOT NULL,"assignedByStaffAccountId" UUID,
"isActive" BOOLEAN NOT NULL DEFAULT true,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMP(3) NOT NULL,
CONSTRAINT "warehouse_staff_assignments_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "warehouses"("id") ON DELETE CASCADE,
CONSTRAINT "warehouse_staff_assignments_staffAccountId_fkey" FOREIGN KEY ("staffAccountId") REFERENCES "staff_accounts"("id") ON DELETE CASCADE,
CONSTRAINT "warehouse_staff_assignments_assignedByStaffAccountId_fkey" FOREIGN KEY ("assignedByStaffAccountId") REFERENCES "staff_accounts"("id") ON DELETE SET NULL);
CREATE UNIQUE INDEX "warehouse_staff_assignments_warehouseId_staffAccountId_key" ON "warehouse_staff_assignments"("warehouseId","staffAccountId");
CREATE INDEX "warehouse_staff_assignments_staffAccountId_isActive_idx" ON "warehouse_staff_assignments"("staffAccountId","isActive");
CREATE TABLE "inventory_reservation_allocations" (
"id" UUID PRIMARY KEY,"reservationId" UUID NOT NULL,"locationId" UUID NOT NULL,"quantity" INTEGER NOT NULL CHECK ("quantity">0),"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
CONSTRAINT "inventory_reservation_allocations_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "inventory_reservations"("id") ON DELETE CASCADE,
CONSTRAINT "inventory_reservation_allocations_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "warehouse_locations"("id") ON DELETE RESTRICT);
CREATE UNIQUE INDEX "inventory_reservation_allocations_reservationId_locationId_key" ON "inventory_reservation_allocations"("reservationId","locationId");
CREATE INDEX "inventory_reservation_allocations_locationId_idx" ON "inventory_reservation_allocations"("locationId");
CREATE TABLE "inventory_location_movements" (
"id" UUID PRIMARY KEY,"productVariantId" UUID NOT NULL,"sourceLocationId" UUID,"destinationLocationId" UUID,"quantity" INTEGER NOT NULL CHECK ("quantity">0),
"movementType" VARCHAR(40) NOT NULL,"referenceType" VARCHAR(40),"referenceId" VARCHAR(120),"idempotencyKey" VARCHAR(120) UNIQUE,"reason" TEXT,"actorStaffAccountId" UUID,
"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
CHECK ("sourceLocationId" IS NOT NULL OR "destinationLocationId" IS NOT NULL),
CHECK ("sourceLocationId" IS NULL OR "destinationLocationId" IS NULL OR "sourceLocationId"<>"destinationLocationId"),
CONSTRAINT "inventory_location_movements_productVariantId_fkey" FOREIGN KEY ("productVariantId") REFERENCES "product_variants"("id") ON DELETE RESTRICT,
CONSTRAINT "inventory_location_movements_sourceLocationId_fkey" FOREIGN KEY ("sourceLocationId") REFERENCES "warehouse_locations"("id") ON DELETE RESTRICT,
CONSTRAINT "inventory_location_movements_destinationLocationId_fkey" FOREIGN KEY ("destinationLocationId") REFERENCES "warehouse_locations"("id") ON DELETE RESTRICT);
CREATE INDEX "inventory_location_movements_productVariantId_createdAt_idx" ON "inventory_location_movements"("productVariantId","createdAt");
CREATE INDEX "inventory_location_movements_sourceLocationId_createdAt_idx" ON "inventory_location_movements"("sourceLocationId","createdAt");
CREATE INDEX "inventory_location_movements_destinationLocationId_createdAt_idx" ON "inventory_location_movements"("destinationLocationId","createdAt");
CREATE INDEX "inventory_location_movements_referenceType_referenceId_idx" ON "inventory_location_movements"("referenceType","referenceId");
CREATE TABLE "inventory_transfers" (
"id" UUID PRIMARY KEY,"reference" VARCHAR(80) NOT NULL UNIQUE,"sourceWarehouseId" UUID NOT NULL,"destinationWarehouseId" UUID NOT NULL,
"status" "InventoryTransferStatus" NOT NULL DEFAULT 'DRAFT',"notes" TEXT,"createdByStaffAccountId" UUID NOT NULL,"receivedByStaffAccountId" UUID,
"dispatchedAt" TIMESTAMP(3),"receivedAt" TIMESTAMP(3),"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMP(3) NOT NULL,
CHECK ("sourceWarehouseId"<>"destinationWarehouseId"),
CONSTRAINT "inventory_transfers_sourceWarehouseId_fkey" FOREIGN KEY ("sourceWarehouseId") REFERENCES "warehouses"("id") ON DELETE RESTRICT,
CONSTRAINT "inventory_transfers_destinationWarehouseId_fkey" FOREIGN KEY ("destinationWarehouseId") REFERENCES "warehouses"("id") ON DELETE RESTRICT,
CONSTRAINT "inventory_transfers_createdByStaffAccountId_fkey" FOREIGN KEY ("createdByStaffAccountId") REFERENCES "staff_accounts"("id") ON DELETE RESTRICT,
CONSTRAINT "inventory_transfers_receivedByStaffAccountId_fkey" FOREIGN KEY ("receivedByStaffAccountId") REFERENCES "staff_accounts"("id") ON DELETE RESTRICT);
CREATE INDEX "inventory_transfers_sourceWarehouseId_status_idx" ON "inventory_transfers"("sourceWarehouseId","status");
CREATE INDEX "inventory_transfers_destinationWarehouseId_status_idx" ON "inventory_transfers"("destinationWarehouseId","status");
CREATE TABLE "inventory_transfer_lines" (
"id" UUID PRIMARY KEY,"transferId" UUID NOT NULL,"productVariantId" UUID NOT NULL,"sourceLocationId" UUID NOT NULL,"destinationLocationId" UUID NOT NULL,
"quantity" INTEGER NOT NULL CHECK ("quantity">0),"receivedQuantity" INTEGER NOT NULL DEFAULT 0 CHECK ("receivedQuantity">=0 AND "receivedQuantity"<="quantity"),
"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
CONSTRAINT "inventory_transfer_lines_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "inventory_transfers"("id") ON DELETE CASCADE,
CONSTRAINT "inventory_transfer_lines_productVariantId_fkey" FOREIGN KEY ("productVariantId") REFERENCES "product_variants"("id") ON DELETE RESTRICT,
CONSTRAINT "inventory_transfer_lines_sourceLocationId_fkey" FOREIGN KEY ("sourceLocationId") REFERENCES "warehouse_locations"("id") ON DELETE RESTRICT,
CONSTRAINT "inventory_transfer_lines_destinationLocationId_fkey" FOREIGN KEY ("destinationLocationId") REFERENCES "warehouse_locations"("id") ON DELETE RESTRICT);
CREATE UNIQUE INDEX "inventory_transfer_lines_transferId_productVariantId_sourceLocationId_destinationLocationId_key" ON "inventory_transfer_lines"("transferId","productVariantId","sourceLocationId","destinationLocationId");
CREATE INDEX "inventory_transfer_lines_productVariantId_idx" ON "inventory_transfer_lines"("productVariantId");
-- Add a legacy warehouse and seed only the difference between aggregate stock and
-- stock already represented in STORAGE/QUARANTINE locations.
INSERT INTO "warehouses" ("id","code","name","isActive","createdAt","updatedAt")
VALUES ('00000000-0000-4000-8000-000000000001','LEGACY-DEFAULT','Legacy Stock Location',true,NOW(),NOW()) ON CONFLICT ("code") DO NOTHING;
INSERT INTO "warehouse_locations" ("id","warehouseId","code","name","type","isActive","createdAt","updatedAt")
SELECT '00000000-0000-4000-8000-000000000002',id,'LEGACY-STORAGE','Legacy Storage','STORAGE',true,NOW(),NOW() FROM "warehouses" WHERE "code"='LEGACY-DEFAULT'
ON CONFLICT ("warehouseId","code") DO NOTHING;
INSERT INTO "warehouse_locations" ("id","warehouseId","code","name","type","isActive","createdAt","updatedAt")
SELECT '00000000-0000-4000-8000-000000000003',id,'LEGACY-QUARANTINE','Legacy Quarantine','QUARANTINE',true,NOW(),NOW() FROM "warehouses" WHERE "code"='LEGACY-DEFAULT'
ON CONFLICT ("warehouseId","code") DO NOTHING;
DO $$ BEGIN
IF EXISTS (SELECT 1 FROM "inventory" i LEFT JOIN (SELECT b."productVariantId",SUM(b.quantity) q FROM "inventory_location_balances" b JOIN "warehouse_locations" l ON l.id=b."locationId" AND l.type='STORAGE' GROUP BY b."productVariantId") x ON x."productVariantId"=i."productVariantId" WHERE COALESCE(x.q,0)>i.quantity)
THEN RAISE EXCEPTION 'STORAGE location totals exceed aggregate sellable inventory; reconcile before migration'; END IF;
IF EXISTS (SELECT 1 FROM "inventory" i LEFT JOIN (SELECT b."productVariantId",SUM(b.quantity) q FROM "inventory_location_balances" b JOIN "warehouse_locations" l ON l.id=b."locationId" AND l.type='QUARANTINE' GROUP BY b."productVariantId") x ON x."productVariantId"=i."productVariantId" WHERE COALESCE(x.q,0)>i."quarantineQuantity")
THEN RAISE EXCEPTION 'QUARANTINE location totals exceed aggregate quarantine; reconcile before migration'; END IF;
END $$;
INSERT INTO "inventory_location_balances" ("id","locationId","productVariantId","quantity","createdAt","updatedAt")
SELECT gen_random_uuid(),l.id,i."productVariantId",i.quantity-COALESCE(x.q,0),NOW(),NOW()
FROM "inventory" i CROSS JOIN "warehouse_locations" l
LEFT JOIN (SELECT b."productVariantId",SUM(b.quantity) q FROM "inventory_location_balances" b JOIN "warehouse_locations" loc ON loc.id=b."locationId" AND loc.type='STORAGE' GROUP BY b."productVariantId") x ON x."productVariantId"=i."productVariantId"
WHERE l.code='LEGACY-STORAGE' AND i.quantity>COALESCE(x.q,0)
ON CONFLICT ("locationId","productVariantId") DO UPDATE SET quantity="inventory_location_balances".quantity+EXCLUDED.quantity, "updatedAt"=NOW();
INSERT INTO "inventory_location_balances" ("id","locationId","productVariantId","quantity","createdAt","updatedAt")
SELECT gen_random_uuid(),l.id,i."productVariantId",i."quarantineQuantity"-COALESCE(x.q,0),NOW(),NOW()
FROM "inventory" i CROSS JOIN "warehouse_locations" l
LEFT JOIN (SELECT b."productVariantId",SUM(b.quantity) q FROM "inventory_location_balances" b JOIN "warehouse_locations" loc ON loc.id=b."locationId" AND loc.type='QUARANTINE' GROUP BY b."productVariantId") x ON x."productVariantId"=i."productVariantId"
WHERE l.code='LEGACY-QUARANTINE' AND i."quarantineQuantity">COALESCE(x.q,0)
ON CONFLICT ("locationId","productVariantId") DO UPDATE SET quantity="inventory_location_balances".quantity+EXCLUDED.quantity, "updatedAt"=NOW();

-- Aggregate reservation counters must agree with the live reservation rows.
DO $$ BEGIN
IF EXISTS (
  SELECT i.id
  FROM "inventory" i
  LEFT JOIN (
    SELECT "inventoryId",SUM(quantity) AS qty
    FROM "inventory_reservations"
    WHERE status='PENDING'
    GROUP BY "inventoryId"
  ) r ON r."inventoryId"=i.id
  WHERE i."reservedQuantity"<>COALESCE(r.qty,0)
) THEN
  RAISE EXCEPTION 'Inventory reservedQuantity does not match pending reservation rows; reconcile reservation state before migration';
END IF;
END $$;

-- Allocate all currently pending reservations across available storage locations.
ALTER TABLE "inventory_reservations" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
DO $$ BEGIN
IF EXISTS (
SELECT i.id FROM "inventory" i LEFT JOIN (SELECT b."productVariantId",SUM(b.quantity) qty FROM "inventory_location_balances" b JOIN "warehouse_locations" l ON l.id=b."locationId" AND l.type='STORAGE' AND l."isActive" JOIN "warehouses" w ON w.id=l."warehouseId" AND w."isActive" GROUP BY b."productVariantId") x ON x."productVariantId"=i."productVariantId"
WHERE i."reservedQuantity">COALESCE(x.qty,0))
THEN RAISE EXCEPTION 'Active reservation quantities exceed eligible STORAGE location stock'; END IF;
END $$;
WITH rr AS (
SELECT r.id,i."productVariantId",r.quantity,SUM(r.quantity) OVER(PARTITION BY i."productVariantId" ORDER BY r."createdAt",r.id)-r.quantity rs,SUM(r.quantity) OVER(PARTITION BY i."productVariantId" ORDER BY r."createdAt",r.id) re
FROM "inventory_reservations" r JOIN "inventory" i ON i.id=r."inventoryId" WHERE r.status='PENDING'
), lr AS (
SELECT b."productVariantId",b."locationId",SUM(b.quantity) OVER(PARTITION BY b."productVariantId" ORDER BY w.code,l.code,b.id)-b.quantity ls,SUM(b.quantity) OVER(PARTITION BY b."productVariantId" ORDER BY w.code,l.code,b.id) le
FROM "inventory_location_balances" b JOIN "warehouse_locations" l ON l.id=b."locationId" AND l.type='STORAGE' AND l."isActive" JOIN "warehouses" w ON w.id=l."warehouseId" AND w."isActive" WHERE b.quantity>0
)
INSERT INTO "inventory_reservation_allocations" ("id","reservationId","locationId","quantity","createdAt")
SELECT gen_random_uuid(),rr.id,lr."locationId",(LEAST(rr.re,lr.le)-GREATEST(rr.rs,lr.ls))::INTEGER,NOW()
FROM rr JOIN lr ON lr."productVariantId"=rr."productVariantId" AND LEAST(rr.re,lr.le)>GREATEST(rr.rs,lr.ls);

ALTER TABLE "inventory_reservation_allocations" ADD COLUMN "pickedQuantity" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "inventory_reservation_allocations" ADD CONSTRAINT "inventory_reservation_allocations_pickedQuantity_check" CHECK ("pickedQuantity">=0 AND "pickedQuantity"<="quantity");
CREATE TABLE "package_item_picks" (
"id" UUID PRIMARY KEY,
"packageItemId" UUID NOT NULL,
"locationId" UUID NOT NULL,
"pickedByStaffAccountId" UUID NOT NULL,
"quantity" INTEGER NOT NULL CHECK ("quantity">0),
"idempotencyKey" VARCHAR(120) NOT NULL UNIQUE,
"pickedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
CONSTRAINT "package_item_picks_packageItemId_fkey" FOREIGN KEY ("packageItemId") REFERENCES "package_items"("id") ON DELETE CASCADE,
CONSTRAINT "package_item_picks_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "warehouse_locations"("id") ON DELETE RESTRICT,
CONSTRAINT "package_item_picks_pickedByStaffAccountId_fkey" FOREIGN KEY ("pickedByStaffAccountId") REFERENCES "staff_accounts"("id") ON DELETE RESTRICT
);
CREATE INDEX "package_item_picks_locationId_pickedAt_idx" ON "package_item_picks"("locationId","pickedAt");
CREATE INDEX "package_item_picks_packageItemId_idx" ON "package_item_picks"("packageItemId");
