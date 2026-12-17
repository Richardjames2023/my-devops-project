ALTER TYPE "InventorySerialStatus" ADD VALUE 'IN_TRANSIT';

ALTER TABLE "inventory_serial_units"
  ADD COLUMN "transferLineId" UUID;

ALTER TABLE "inventory_serial_units"
  ADD CONSTRAINT "inventory_serial_units_transferLineId_fkey"
  FOREIGN KEY ("transferLineId") REFERENCES "inventory_transfer_lines"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "inventory_serial_units_transferLineId_status_idx"
  ON "inventory_serial_units"("transferLineId","status");
