import { describe, expect, it } from "vitest";
import { createPurchaseOrderSchema, inspectGoodsSchema, receiveGoodsSchema, registerBarcodeSchema } from "../src/modules/warehouse-receiving/receiving.validation";

const variantId = "00000000-0000-4000-8000-000000000001";
const poLineId = "00000000-0000-4000-8000-000000000002";
const warehouseId = "00000000-0000-4000-8000-000000000003";
const receivingLocationId = "00000000-0000-4000-8000-000000000004";
const quarantineLocationId = "00000000-0000-4000-8000-000000000005";

describe("warehouse receiving validation", () => {
  it("accepts a purchase order with a cost snapshot and defaults tolerance to zero", () => {
    const result = createPurchaseOrderSchema.parse({
      reference: "PO-2026-001",
      supplierName: "Acme Supplies",
      lines: [{ productVariantId: variantId, orderedQuantity: 12, unitCost: "2500.00" }],
    });
    expect(result.overReceiptTolerancePct).toBe(0);
    expect(result.lines[0].unitCost).toBe("2500.00");
  });

  it("rejects duplicate variants on one purchase order", () => {
    const result = createPurchaseOrderSchema.safeParse({
      reference: "PO-2026-002",
      supplierName: "Acme Supplies",
      lines: [
        { productVariantId: variantId, orderedQuantity: 2, unitCost: "10" },
        { productVariantId: variantId, orderedQuantity: 3, unitCost: "10" },
      ],
    });
    expect(result.success).toBe(false);
  });

  it("accepts partial receipt quantities when accepted and damaged add up to delivered", () => {
    const result = receiveGoodsSchema.safeParse({
      idempotencyKey: "receiving-session-001",
      receiptNumber: "GR-2026-001",
      warehouseId, receivingLocationId, quarantineLocationId,
      lines: [{
        purchaseOrderLineId: poLineId,
        deliveredQuantity: 10,
        acceptedQuantity: 8,
        damagedQuantity: 2,
        damageReason: "Crushed packaging",
      }],
    });
    expect(result.success).toBe(true);
  });

  it("requires a reason when damaged quantity is non-zero", () => {
    const result = receiveGoodsSchema.safeParse({
      idempotencyKey: "receiving-session-002",
      receiptNumber: "GR-2026-002",
      warehouseId, receivingLocationId, quarantineLocationId,
      lines: [{
        purchaseOrderLineId: poLineId,
        deliveredQuantity: 4,
        acceptedQuantity: 3,
        damagedQuantity: 1,
      }],
    });
    expect(result.success).toBe(false);
  });

  it("rejects a receipt whose accepted and damaged counts do not equal delivered", () => {
    const result = receiveGoodsSchema.safeParse({
      idempotencyKey: "receiving-session-003",
      receiptNumber: "GR-2026-003",
      warehouseId, receivingLocationId, quarantineLocationId,
      lines: [{
        purchaseOrderLineId: poLineId,
        deliveredQuantity: 4,
        acceptedQuantity: 4,
        damagedQuantity: 1,
      }],
    });
    expect(result.success).toBe(false);
  });

  it("preserves leading zeroes in barcode values", () => {
    const result = registerBarcodeSchema.parse({
      barcode: "0012345678905",
      symbology: "EAN13",
      packagingLevel: "UNIT",
    });
    expect(result.barcode).toBe("0012345678905");
  });
  it("requires rejection reasons and reconciled quantities for goods inspection", () => {
    const invalid = inspectGoodsSchema.safeParse({
      reference: "INSP-001",
      idempotencyKey: "inspection-session-001",
      lines: [{
        goodsReceiptLineId: poLineId,
        inspectedQuantity: 3,
        acceptedQuantity: 2,
        rejectedQuantity: 1,
      }],
    });
    expect(invalid.success).toBe(false);
    const valid = inspectGoodsSchema.safeParse({
      reference: "INSP-002",
      idempotencyKey: "inspection-session-002",
      lines: [{
        goodsReceiptLineId: poLineId,
        inspectedQuantity: 3,
        acceptedQuantity: 2,
        rejectedQuantity: 1,
        reason: "Screen cracked",
      }],
    });
    expect(valid.success).toBe(true);
  });

});
