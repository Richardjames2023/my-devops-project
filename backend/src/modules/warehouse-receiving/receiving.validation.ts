import { z } from "zod";

const money = z.string().regex(/^\d+(?:\.\d{1,2})?$/, "Enter a valid amount");

export const createPurchaseOrderSchema = z.object({
  reference: z.string().trim().min(2).max(80),
  supplierName: z.string().trim().min(2).max(180).optional(),
  supplierId: z.uuid().optional(),
  supplierReference: z.string().trim().max(120).optional(),
  currency: z.string().trim().length(3).default("NGN"),
  overReceiptTolerancePct: z.number().min(0).max(100).default(0),
  notes: z.string().trim().max(1000).optional(),
  expectedDeliveryDate: z.coerce.date().optional(),
  paymentTerms: z.string().trim().max(240).optional(),
  lines: z.array(z.object({
    productVariantId: z.uuid(),
    orderedQuantity: z.number().int().positive().max(1_000_000),
    unitCost: money,
  })).min(1).max(200),
}).superRefine((data, ctx) => {
  if (!data.supplierId && !data.supplierName?.trim()) ctx.addIssue({ code: "custom", path: ["supplierId"], message: "Select a supplier or provide a supplier name" });
  const ids = data.lines.map((line) => line.productVariantId);
  if (new Set(ids).size !== ids.length) {
    ctx.addIssue({ code: "custom", path: ["lines"], message: "A product variant may appear only once on a purchase order" });
  }
});

export const receiveGoodsSchema = z.object({
  idempotencyKey: z.string().trim().min(8).max(120),
  receiptNumber: z.string().trim().min(2).max(80),
  warehouseId: z.uuid(),
  receivingLocationId: z.uuid(),
  quarantineLocationId: z.uuid(),
  notes: z.string().trim().max(1000).optional(),
  lines: z.array(z.object({
    purchaseOrderLineId: z.uuid(),
    deliveredQuantity: z.number().int().positive().max(1_000_000),
    acceptedQuantity: z.number().int().min(0).max(1_000_000),
    damagedQuantity: z.number().int().min(0).max(1_000_000),
    damageReason: z.string().trim().max(500).optional(),
    batchNumber: z.string().trim().min(1).max(100).optional(),
    expiryDate: z.coerce.date().optional(),
    acceptedSerialNumbers: z.array(z.string().trim().toUpperCase().min(1).max(120)).max(10000).optional(),
    damagedSerialNumbers: z.array(z.string().trim().min(1).max(120)).max(10000).optional(),
  }).superRefine((line, ctx) => {
    if (line.acceptedQuantity + line.damagedQuantity !== line.deliveredQuantity) {
      ctx.addIssue({ code: "custom", path: ["acceptedQuantity"], message: "Accepted plus damaged quantity must equal delivered quantity" });
    }
    if (line.damagedQuantity > 0 && !line.damageReason?.trim()) {
      ctx.addIssue({ code: "custom", path: ["damageReason"], message: "A reason is required for damaged units" });
    }
  })).min(1).max(200),
}).superRefine((data, ctx) => {
  const ids = data.lines.map((line) => line.purchaseOrderLineId);
  if (new Set(ids).size !== ids.length) {
    ctx.addIssue({ code: "custom", path: ["lines"], message: "A purchase order line may appear only once per receipt" });
  }
});

export const amendPurchaseOrderToleranceSchema = z.object({
  overReceiptTolerancePct: z.number().min(0).max(100),
  reason: z.string().trim().min(5).max(500),
});

export type CreatePurchaseOrderInput = z.infer<typeof createPurchaseOrderSchema>;
export type ReceiveGoodsInput = z.infer<typeof receiveGoodsSchema>;

export const registerBarcodeSchema = z.object({
  barcode: z.string().trim().min(1).max(64).regex(/^[0-9A-Za-z-]+$/, "Barcode must be a string of letters, digits or hyphens"),
  symbology: z.enum(["GTIN", "EAN13", "UPC_A", "CODE128", "QR"]).default("GTIN"),
  packagingLevel: z.enum(["UNIT", "INNER_PACK", "CARTON", "PALLET"]).default("UNIT"),
  unitsPerPackage: z.number().int().positive().max(1000000).default(1),
  isPrimary: z.boolean().default(false),
});

export const inspectGoodsSchema = z.object({
  reference: z.string().trim().min(2).max(80),
  idempotencyKey: z.string().trim().min(8).max(120),
  notes: z.string().trim().max(1000).optional(),
  lines: z.array(z.object({
    goodsReceiptLineId: z.uuid(),
    inspectedQuantity: z.number().int().positive().max(1_000_000),
    acceptedQuantity: z.number().int().min(0).max(1_000_000),
    rejectedQuantity: z.number().int().min(0).max(1_000_000),
    rejectedSerialNumbers: z.array(z.string().trim().toUpperCase().min(1).max(120)).max(10000).optional(),
    reason: z.string().trim().max(500).optional(),
  }).superRefine((line, ctx) => {
    if (line.acceptedQuantity + line.rejectedQuantity !== line.inspectedQuantity) {
      ctx.addIssue({ code: "custom", path: ["acceptedQuantity"], message: "Accepted plus rejected quantity must equal inspected quantity" });
    }
    if (line.rejectedSerialNumbers && line.rejectedSerialNumbers.length !== line.rejectedQuantity) ctx.addIssue({ code: "custom", path: ["rejectedSerialNumbers"], message: "Rejected serial count must match rejected quantity" });
    if (line.rejectedSerialNumbers && new Set(line.rejectedSerialNumbers).size !== line.rejectedSerialNumbers.length) ctx.addIssue({ code: "custom", path: ["rejectedSerialNumbers"], message: "Rejected serial numbers must be unique" });
    if (line.rejectedQuantity > 0 && !line.reason?.trim()) {
      ctx.addIssue({ code: "custom", path: ["reason"], message: "A reason is required for rejected units" });
    }
  })).min(1).max(200),
}).superRefine((data, ctx) => {
  const ids = data.lines.map((line) => line.goodsReceiptLineId);
  if (new Set(ids).size !== ids.length) {
    ctx.addIssue({ code: "custom", path: ["lines"], message: "A receipt line may appear only once per inspection" });
  }
});

export const completePutawaySchema = z.object({
  destinationLocationId: z.uuid(),
  quantity: z.number().int().positive().max(1_000_000),
  idempotencyKey: z.string().trim().min(8).max(120),
});

export type InspectGoodsInput = z.infer<typeof inspectGoodsSchema>;
export type CompletePutawayInput = z.infer<typeof completePutawaySchema>;

export const createWarehouseSchema = z.object({
  code: z.string().trim().min(2).max(40).regex(/^[A-Za-z0-9-]+$/),
  name: z.string().trim().min(2).max(160),
});

export const createWarehouseLocationSchema = z.object({
  code: z.string().trim().min(1).max(80),
  name: z.string().trim().min(2).max(160),
  type: z.enum(["RECEIVING", "STORAGE", "QUARANTINE"]),
  parentId: z.uuid().optional(),
});

export const updatePurchaseOrderSchema = z.object({
  supplierId: z.uuid().optional(),
  supplierReference: z.string().trim().max(120).nullable().optional(),
  currency: z.string().trim().length(3).optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  expectedDeliveryDate: z.coerce.date().nullable().optional(),
  paymentTerms: z.string().trim().max(240).nullable().optional(),
  lines: z.array(z.object({
    productVariantId: z.uuid(),
    orderedQuantity: z.number().int().positive().max(1_000_000),
    unitCost: money,
  })).min(1).max(200).optional(),
}).refine(data => Object.keys(data).length > 0, "At least one field is required").superRefine((data,ctx)=>{
  if(data.lines){const ids=data.lines.map(x=>x.productVariantId);if(new Set(ids).size!==ids.length)ctx.addIssue({code:"custom",path:["lines"],message:"A product variant may appear only once on a purchase order"});}
});
export const cancelPurchaseOrderSchema = z.object({reason:z.string().trim().min(5).max(500)});

export const quarantineDispositionSchema = z.object({
 reference:z.string().trim().min(2).max(80),
 idempotencyKey:z.string().trim().min(8).max(120),
 productVariantId:z.uuid(),
 warehouseId:z.uuid(),
 quarantineLocationId:z.uuid(),
 destinationLocationId:z.uuid().optional(),
 type:z.enum(["RELEASE","WRITE_OFF"]),
 quantity:z.number().int().positive().max(1000000),
 reason:z.string().trim().min(5).max(500),
}).superRefine((data,ctx)=>{if(data.type==="RELEASE"&&!data.destinationLocationId)ctx.addIssue({code:"custom",path:["destinationLocationId"],message:"A storage destination is required when releasing stock"});if(data.type==="WRITE_OFF"&&data.destinationLocationId)ctx.addIssue({code:"custom",path:["destinationLocationId"],message:"Write-offs cannot have a destination"});});

export const supplierInvoiceSchema=z.object({
 invoiceNumber:z.string().trim().min(2).max(100),
 purchaseOrderId:z.uuid(),
 invoiceDate:z.coerce.date(),
 dueDate:z.coerce.date().optional(),
 lines:z.array(z.object({purchaseOrderLineId:z.uuid(),invoicedQuantity:z.number().int().positive().max(1000000),invoicedUnitCost:money})).min(1).max(200),
});
export const supplierInvoiceReviewSchema=z.object({decision:z.enum(["APPROVED","REJECTED"]),reason:z.string().trim().min(5).max(500)});


export const updateWarehouseSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  isActive: z.boolean().optional(),
}).refine(value => Object.keys(value).length > 0, "At least one field is required");

export const updateWarehouseLocationSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  isActive: z.boolean().optional(),
  parentId: z.uuid().nullable().optional(),
}).refine(value => Object.keys(value).length > 0, "At least one field is required");
