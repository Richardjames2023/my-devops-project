ALTER TYPE "InventorySerialStatus" ADD VALUE IF NOT EXISTS 'RESERVED';

ALTER TABLE "inventory_serial_units"
  ADD COLUMN "reservationId" UUID;

ALTER TABLE "inventory_serial_units"
  ADD CONSTRAINT "inventory_serial_units_reservationId_fkey"
  FOREIGN KEY ("reservationId") REFERENCES "inventory_reservations"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "inventory_serial_units_reservationId_status_idx"
  ON "inventory_serial_units"("reservationId","status");
