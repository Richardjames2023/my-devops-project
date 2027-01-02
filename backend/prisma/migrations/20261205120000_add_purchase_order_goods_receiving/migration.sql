CREATE TYPE "PurchaseOrderStatus" AS ENUM ('DRAFT', 'OPEN', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED');

CREATE TABLE "product_variant_barcodes" (
  "id" UUID NOT NULL,
  "productVariantId" UUID NOT NULL,
  "barcode" VARCHAR(64) NOT NULL,
  "symbology" VARCHAR(24) NOT NULL DEFAULT 'GTIN',
  "packagingLevel" VARCHAR(24) NOT NULL DEFAULT 'UNIT',
  "isPrimary" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "product_variant_barcodes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "product_variant_barcodes_barcode_key" ON "product_variant_barcodes"("barcode");
CREATE INDEX "product_variant_barcodes_productVariantId_idx" ON "product_variant_barcodes"("productVariantId");
ALTER TABLE "product_variant_barcodes" ADD CONSTRAINT "product_variant_barcodes_productVariantId_fkey"
  FOREIGN KEY ("productVariantId") REFERENCES "product_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "purchase_orders" (
  "id" UUID NOT NULL,
  "reference" VARCHAR(80) NOT NULL,
  "supplierName" VARCHAR(180) NOT NULL,
  "supplierReference" VARCHAR(120),
  "currency" VARCHAR(3) NOT NULL DEFAULT 'NGN',
  "status" "PurchaseOrderStatus" NOT NULL DEFAULT 'DRAFT',
  "overReceiptTolerancePct" DECIMAL(5,2) NOT NULL DEFAULT 0,
  "notes" VARCHAR(1000),
  "createdByStaffAccountId" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "purchase_orders_overReceiptTolerancePct_check" CHECK ("overReceiptTolerancePct" >= 0 AND "overReceiptTolerancePct" <= 100)
);
CREATE UNIQUE INDEX "purchase_orders_reference_key" ON "purchase_orders"("reference");
CREATE INDEX "purchase_orders_status_createdAt_idx" ON "purchase_orders"("status", "createdAt");
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_createdByStaffAccountId_fkey"
  FOREIGN KEY ("createdByStaffAccountId") REFERENCES "staff_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "purchase_order_lines" (
  "id" UUID NOT NULL,
  "purchaseOrderId" UUID NOT NULL,
  "productVariantId" UUID NOT NULL,
  "orderedQuantity" INTEGER NOT NULL,
  "unitCost" DECIMAL(12,2) NOT NULL,
  "currency" VARCHAR(3) NOT NULL DEFAULT 'NGN',
  CONSTRAINT "purchase_order_lines_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "purchase_order_lines_orderedQuantity_check" CHECK ("orderedQuantity" > 0),
  CONSTRAINT "purchase_order_lines_unitCost_check" CHECK ("unitCost" >= 0)
);
CREATE UNIQUE INDEX "purchase_order_lines_purchaseOrderId_productVariantId_key" ON "purchase_order_lines"("purchaseOrderId", "productVariantId");
CREATE INDEX "purchase_order_lines_productVariantId_idx" ON "purchase_order_lines"("productVariantId");
ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_purchaseOrderId_fkey"
  FOREIGN KEY ("purchaseOrderId") REFERENCES "purchase_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_productVariantId_fkey"
  FOREIGN KEY ("productVariantId") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "goods_receipts" (
  "id" UUID NOT NULL,
  "receiptNumber" VARCHAR(80) NOT NULL,
  "purchaseOrderId" UUID NOT NULL,
  "receivedByStaffAccountId" UUID NOT NULL,
  "idempotencyKey" VARCHAR(120) NOT NULL,
  "notes" VARCHAR(1000),
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "goods_receipts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "goods_receipts_receiptNumber_key" ON "goods_receipts"("receiptNumber");
CREATE UNIQUE INDEX "goods_receipts_idempotencyKey_key" ON "goods_receipts"("idempotencyKey");
CREATE INDEX "goods_receipts_purchaseOrderId_receivedAt_idx" ON "goods_receipts"("purchaseOrderId", "receivedAt");
CREATE INDEX "goods_receipts_receivedByStaffAccountId_receivedAt_idx" ON "goods_receipts"("receivedByStaffAccountId", "receivedAt");
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_purchaseOrderId_fkey"
  FOREIGN KEY ("purchaseOrderId") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_receivedByStaffAccountId_fkey"
  FOREIGN KEY ("receivedByStaffAccountId") REFERENCES "staff_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "goods_receipt_lines" (
  "id" UUID NOT NULL,
  "goodsReceiptId" UUID NOT NULL,
  "purchaseOrderLineId" UUID NOT NULL,
  "deliveredQuantity" INTEGER NOT NULL,
  "acceptedQuantity" INTEGER NOT NULL,
  "damagedQuantity" INTEGER NOT NULL DEFAULT 0,
  "unitCost" DECIMAL(12,2) NOT NULL,
  "damageReason" VARCHAR(500),
  CONSTRAINT "goods_receipt_lines_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "goods_receipt_lines_quantities_check" CHECK (
    "deliveredQuantity" > 0 AND "acceptedQuantity" >= 0 AND "damagedQuantity" >= 0
    AND "acceptedQuantity" + "damagedQuantity" = "deliveredQuantity"
  ),
  CONSTRAINT "goods_receipt_lines_unitCost_check" CHECK ("unitCost" >= 0)
);
CREATE UNIQUE INDEX "goods_receipt_lines_goodsReceiptId_purchaseOrderLineId_key" ON "goods_receipt_lines"("goodsReceiptId", "purchaseOrderLineId");
CREATE INDEX "goods_receipt_lines_purchaseOrderLineId_idx" ON "goods_receipt_lines"("purchaseOrderLineId");
ALTER TABLE "goods_receipt_lines" ADD CONSTRAINT "goods_receipt_lines_goodsReceiptId_fkey"
  FOREIGN KEY ("goodsReceiptId") REFERENCES "goods_receipts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "goods_receipt_lines" ADD CONSTRAINT "goods_receipt_lines_purchaseOrderLineId_fkey"
  FOREIGN KEY ("purchaseOrderLineId") REFERENCES "purchase_order_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
