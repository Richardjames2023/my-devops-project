CREATE TYPE "SupplierInvoiceStatus" AS ENUM ('DRAFT','VARIANCE','APPROVED','REJECTED');
CREATE TABLE "supplier_invoices" (
 "id" UUID NOT NULL,"invoiceNumber" VARCHAR(100) NOT NULL,"purchaseOrderId" UUID NOT NULL,"supplierId" UUID,
 "invoiceDate" TIMESTAMP(3) NOT NULL,"dueDate" TIMESTAMP(3),"currency" VARCHAR(3) NOT NULL,
 "expectedTotal" DECIMAL(14,2) NOT NULL,"invoicedTotal" DECIMAL(14,2) NOT NULL,"varianceTotal" DECIMAL(14,2) NOT NULL,
 "status" "SupplierInvoiceStatus" NOT NULL DEFAULT 'DRAFT',"reviewReason" VARCHAR(500),"reviewedByStaffId" UUID,
 "reviewedAt" TIMESTAMP(3),"createdByStaffId" UUID NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "supplier_invoices_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "supplier_invoices_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "supplier_invoices_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE,
 CONSTRAINT "supplier_invoices_createdByStaffId_fkey" FOREIGN KEY ("createdByStaffId") REFERENCES "staff_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "supplier_invoices_reviewedByStaffId_fkey" FOREIGN KEY ("reviewedByStaffId") REFERENCES "staff_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "supplier_invoices_supplierId_invoiceNumber_key" ON "supplier_invoices"("supplierId","invoiceNumber");
CREATE INDEX "supplier_invoices_purchaseOrderId_status_idx" ON "supplier_invoices"("purchaseOrderId","status");
CREATE INDEX "supplier_invoices_dueDate_status_idx" ON "supplier_invoices"("dueDate","status");
CREATE TABLE "supplier_invoice_lines" (
 "id" UUID NOT NULL,"supplierInvoiceId" UUID NOT NULL,"purchaseOrderLineId" UUID NOT NULL,"receivedQuantity" INTEGER NOT NULL,
 "invoicedQuantity" INTEGER NOT NULL,"expectedUnitCost" DECIMAL(12,2) NOT NULL,"invoicedUnitCost" DECIMAL(12,2) NOT NULL,
 "quantityVariance" INTEGER NOT NULL,"unitCostVariance" DECIMAL(12,2) NOT NULL,"lineVariance" DECIMAL(14,2) NOT NULL,
 CONSTRAINT "supplier_invoice_lines_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "supplier_invoice_lines_supplierInvoiceId_fkey" FOREIGN KEY ("supplierInvoiceId") REFERENCES "supplier_invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "supplier_invoice_lines_purchaseOrderLineId_fkey" FOREIGN KEY ("purchaseOrderLineId") REFERENCES "purchase_order_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "supplier_invoice_lines_supplierInvoiceId_purchaseOrderLineId_key" ON "supplier_invoice_lines"("supplierInvoiceId","purchaseOrderLineId");
CREATE INDEX "supplier_invoice_lines_purchaseOrderLineId_idx" ON "supplier_invoice_lines"("purchaseOrderLineId");
