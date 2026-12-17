CREATE TABLE "inventory_transfer_line_batches" (
  "id" UUID NOT NULL,
  "transferLineId" UUID NOT NULL,
  "batchId" UUID NOT NULL,
  "quantity" INTEGER NOT NULL,
  "receivedQuantity" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "inventory_transfer_line_batches_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "inventory_transfer_line_batches_transferLineId_batchId_key"
  ON "inventory_transfer_line_batches"("transferLineId","batchId");
CREATE INDEX "inventory_transfer_line_batches_batchId_idx"
  ON "inventory_transfer_line_batches"("batchId");
ALTER TABLE "inventory_transfer_line_batches"
  ADD CONSTRAINT "inventory_transfer_line_batches_transferLineId_fkey"
  FOREIGN KEY ("transferLineId") REFERENCES "inventory_transfer_lines"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "inventory_transfer_line_batches"
  ADD CONSTRAINT "inventory_transfer_line_batches_batchId_fkey"
  FOREIGN KEY ("batchId") REFERENCES "inventory_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "inventory_transfer_line_batches"
  ADD CONSTRAINT "inventory_transfer_line_batches_quantity_check"
  CHECK ("quantity" > 0 AND "receivedQuantity" >= 0 AND "receivedQuantity" <= "quantity");
