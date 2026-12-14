import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import { createAuditLog } from "../../common/utils/audit-log";
import type { CreatePurchaseOrderInput, ReceiveGoodsInput, InspectGoodsInput } from "./receiving.validation";
import { assertWarehouseStaffAccess, getAccessibleWarehouseIds } from "./warehouse-access.service";
import { applyFifoLocationDelta } from "../inventory/inventory-batch.service";

export async function listPurchasableVariants() {
  return prisma.productVariant.findMany({
    where: { isActive: true, product: { isActive: true } },
    orderBy: [{ product: { name: "asc" } }, { sku: "asc" }],
    take: 500,
    select: { id: true, sku: true, name: true, product: { select: { name: true } }, costPrice: true, barcodes: { select: { id: true, barcode: true, symbology: true, packagingLevel: true, unitsPerPackage: true, isPrimary: true } } },
  });
}

export async function createPurchaseOrder(input: CreatePurchaseOrderInput, staffAccountId: string) {
  return prisma.$transaction(async (tx) => {
    const variants = await tx.productVariant.findMany({
      where: { id: { in: input.lines.map((line) => line.productVariantId) } },
      select: { id: true },
    });
    if (variants.length !== input.lines.length) throw new AppError("One or more product variants were not found", 404);
    const supplier = input.supplierId
      ? await tx.supplier.findFirst({ where: { id: input.supplierId, isActive: true }, select: { id: true, name: true, paymentTerms: true, defaultCurrency: true } })
      : null;
    if (input.supplierId && !supplier) throw new AppError("Active supplier not found", 404);
    const supplierName = supplier?.name ?? input.supplierName?.trim();
    if (!supplierName) throw new AppError("A supplier is required", 400);

    const created = await tx.purchaseOrder.create({
      data: {
        reference: input.reference,
        supplierName,
        ...(supplier ? { supplierId: supplier.id } : {}),
        ...(input.supplierReference !== undefined ? { supplierReference: input.supplierReference } : {}),
        currency: input.currency.toUpperCase(),
        overReceiptTolerancePct: input.overReceiptTolerancePct,
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(input.expectedDeliveryDate !== undefined ? { expectedDeliveryDate: input.expectedDeliveryDate } : {}),
        ...(input.paymentTerms !== undefined ? { paymentTerms: input.paymentTerms } : supplier?.paymentTerms ? { paymentTerms: supplier.paymentTerms } : {}),
        status: "DRAFT",
        createdByStaffAccountId: staffAccountId,
        lines: {
          create: input.lines.map((line) => ({
            productVariantId: line.productVariantId,
            orderedQuantity: line.orderedQuantity,
            unitCost: new Prisma.Decimal(line.unitCost),
            currency: input.currency.toUpperCase(),
          })),
        },
      },
      include: { lines: { include: { productVariant: { include: { product: { select: { name: true } } } } } } },
    });
    await createAuditLog(tx, { staffAccountId, action: "PURCHASE_ORDER_CREATED", entity: "PurchaseOrder", entityId: created.id, newValues: { reference: created.reference, supplierId: created.supplierId, expectedDeliveryDate: created.expectedDeliveryDate?.toISOString() ?? null, lineCount: created.lines.length } });
    return created;
  });
}

export async function issuePurchaseOrder(purchaseOrderId: string, staffAccountId: string) {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM purchase_orders WHERE id = ${purchaseOrderId}::uuid FOR UPDATE
    `;
    if (locked.length === 0) throw new AppError("Purchase order not found", 404);

    const order = await tx.purchaseOrder.findUnique({
      where: { id: purchaseOrderId },
      include: { lines: true },
    });
    if (!order) throw new AppError("Purchase order not found", 404);
    if (order.status !== "APPROVED") {
      throw new AppError("Only approved purchase orders can be issued", 409);
    }
    if (order.lines.length === 0) {
      throw new AppError("A purchase order must contain at least one product before it can be issued", 409);
    }

    const updated = await tx.purchaseOrder.update({
      where: { id: purchaseOrderId },
      data: { status: "OPEN" },
    });

    await createAuditLog(tx, {
      staffAccountId,
      action: "PURCHASE_ORDER_ISSUED",
      entity: "PurchaseOrder",
      entityId: purchaseOrderId,
      oldValues: { status: "APPROVED" },
      newValues: { status: "OPEN", reference: order.reference },
    });

    return updated;
  }, { timeout: 30_000 });
}

export async function amendPurchaseOrderTolerance(
  purchaseOrderId: string,
  input: { overReceiptTolerancePct: number; reason: string },
  staffAccountId: string,
) {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM purchase_orders WHERE id = ${purchaseOrderId}::uuid FOR UPDATE
    `;
    if (locked.length === 0) throw new AppError("Purchase order not found", 404);

    const order = await tx.purchaseOrder.findUnique({
      where: { id: purchaseOrderId },
      include: { lines: true },
    });
    if (!order || !["OPEN", "PARTIALLY_RECEIVED"].includes(order.status)) {
      throw new AppError("Only open or partially received purchase orders can be amended", 409);
    }

    for (const line of order.lines) {
      const received = await tx.goodsReceiptLine.aggregate({
        where: { purchaseOrderLineId: line.id },
        _sum: { deliveredQuantity: true },
      });
      const alreadyReceived = received._sum.deliveredQuantity ?? 0;
      const revisedMaximum = Math.floor(line.orderedQuantity * (1 + input.overReceiptTolerancePct / 100));
      if (alreadyReceived > revisedMaximum) {
        throw new AppError(
          "The amended tolerance cannot be lower than quantities already received",
          409,
          true,
          "TOLERANCE_BELOW_RECEIVED_QUANTITY",
        );
      }
    }

    const updated = await tx.purchaseOrder.update({
      where: { id: purchaseOrderId },
      data: { overReceiptTolerancePct: new Prisma.Decimal(input.overReceiptTolerancePct) },
    });

    await createAuditLog(tx, {
      staffAccountId,
      action: "PURCHASE_ORDER_RECEIPT_TOLERANCE_AMENDED",
      entity: "PurchaseOrder",
      entityId: purchaseOrderId,
      oldValues: { overReceiptTolerancePct: order.overReceiptTolerancePct.toString() },
      newValues: {
        overReceiptTolerancePct: input.overReceiptTolerancePct,
        reason: input.reason,
      },
    });

    return updated;
  }, { timeout: 30_000 });
}

export async function listPurchaseOrders(status?: "DRAFT" | "APPROVED" | "OPEN" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED") {
  return prisma.purchaseOrder.findMany({
    where: status ? { status } : {},
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { lines: { include: { productVariant: { include: { product: { select: { name: true, category: { select: { requiresBatchTracking: true, requiresExpiryTracking: true, requiresSerialTracking: true } } } }, barcodes: true } } } } },
  });
}

export async function getPurchaseOrder(purchaseOrderId:string){
 const order=await prisma.purchaseOrder.findUnique({where:{id:purchaseOrderId},include:{
  supplier:{select:{id:true,code:true,name:true,email:true,phone:true,paymentTerms:true}},
  lines:{include:{productVariant:{include:{product:{select:{name:true}},barcodes:true}}}},
  receipts:{orderBy:{receivedAt:"desc"},include:{lines:true}},
  invoices:{orderBy:{createdAt:"desc"},select:{id:true,invoiceNumber:true,status:true,expectedTotal:true,invoicedTotal:true,varianceTotal:true}}
 }});
 if(!order)throw new AppError("Purchase order not found",404);
 return order;
}

export async function registerVariantBarcode(
  productVariantId: string,
  input: { barcode: string; symbology: string; packagingLevel: string; unitsPerPackage: number; isPrimary: boolean },
  staffAccountId: string,
) {
  const variant = await prisma.productVariant.findUnique({ where: { id: productVariantId }, select: { id: true } });
  if (!variant) throw new AppError("Product variant not found", 404);
  return prisma.$transaction(async (tx) => {
    if (input.isPrimary) {
      await tx.productVariantBarcode.updateMany({
        where: { productVariantId },
        data: { isPrimary: false },
      });
    }
    const barcode = await tx.productVariantBarcode.create({ data: { productVariantId, ...input } });
    await createAuditLog(tx, { staffAccountId, action: "PRODUCT_VARIANT_BARCODE_REGISTERED", entity: "ProductVariantBarcode", entityId: barcode.id, newValues: { productVariantId, barcode: barcode.barcode, packagingLevel: barcode.packagingLevel, unitsPerPackage: barcode.unitsPerPackage, isPrimary: barcode.isPrimary } });
    return barcode;
  });
}

export async function lookupReceivingBarcode(purchaseOrderId: string, barcode: string) {
  const match = await prisma.productVariantBarcode.findUnique({
    where: { barcode },
    include: { productVariant: { include: { product: { select: { name: true } } } } },
  });
  if (!match) throw new AppError("Barcode not recognised. Search for the product or add its barcode before receiving.", 404);
  const line = await prisma.purchaseOrderLine.findUnique({
    where: { purchaseOrderId_productVariantId: { purchaseOrderId, productVariantId: match.productVariantId } },
    include: { purchaseOrder: { select: { status: true } } },
  });
  if (match.unitsPerPackage < 1) throw new AppError("Barcode package conversion is invalid", 409);
  if (!line || !["OPEN", "PARTIALLY_RECEIVED"].includes(line.purchaseOrder.status)) {
    throw new AppError("This product is not an open line on the selected purchase order", 409);
  }
  const received = await prisma.goodsReceiptLine.aggregate({
    where: { purchaseOrderLineId: line.id },
    _sum: { deliveredQuantity: true },
  });
  return {
    barcode: match.barcode,
    packagingLevel: match.packagingLevel,
    unitsPerPackage: match.unitsPerPackage,
    productVariantId: match.productVariantId,
    sku: match.productVariant.sku,
    variantName: match.productVariant.name,
    productName: match.productVariant.product.name,
    purchaseOrderLineId: line.id,
    orderedQuantity: line.orderedQuantity,
    previouslyReceivedQuantity: received._sum.deliveredQuantity ?? 0,
    unitCost: line.unitCost.toString(),
  };
}

export async function receiveGoods(
  purchaseOrderId: string,
  input: ReceiveGoodsInput,
  staffAccountId: string,
  auditMeta?: { ipAddress?: string; userAgent?: string },
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.goodsReceipt.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      include: { lines: true },
    });
    if (existing) {
      if (existing.purchaseOrderId !== purchaseOrderId) throw new AppError("Idempotency key was already used for another purchase order", 409);
      return { receipt: existing, replayed: true };
    }

    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM purchase_orders WHERE id = ${purchaseOrderId}::uuid FOR UPDATE
    `;
    if (locked.length === 0) throw new AppError("Purchase order not found", 404);

    // Recheck after acquiring the purchase-order lock: a concurrent retry with
    // the same idempotency key may have completed while this request waited.
    const replay = await tx.goodsReceipt.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      include: { lines: true },
    });
    if (replay) {
      if (replay.purchaseOrderId !== purchaseOrderId) throw new AppError("Idempotency key was already used for another purchase order", 409);
      return { receipt: replay, replayed: true };
    }

    const order = await tx.purchaseOrder.findUnique({
      where: { id: purchaseOrderId },
      include: { lines: true },
    });
    if (!order || !["OPEN", "PARTIALLY_RECEIVED"].includes(order.status)) {
      throw new AppError("This purchase order is not open for receiving", 409);
    }

    const [warehouse, receivingLocation, quarantineLocation] = await Promise.all([
      tx.warehouse.findUnique({ where: { id: input.warehouseId } }),
      tx.warehouseLocation.findUnique({ where: { id: input.receivingLocationId } }),
      tx.warehouseLocation.findUnique({ where: { id: input.quarantineLocationId } }),
    ]);
    if (!warehouse?.isActive) throw new AppError("Warehouse is not active", 409);
    await assertWarehouseStaffAccess(tx, warehouse.id, staffAccountId);
    if (!receivingLocation?.isActive || receivingLocation.type !== "RECEIVING" || receivingLocation.warehouseId !== warehouse.id) {
      throw new AppError("Select an active receiving location in the selected warehouse", 400);
    }
    if (!quarantineLocation?.isActive || quarantineLocation.type !== "QUARANTINE" || quarantineLocation.warehouseId !== warehouse.id) {
      throw new AppError("Select an active quarantine location in the selected warehouse", 400);
    }

    const lineIds = input.lines.map((line) => line.purchaseOrderLineId);
    const orderLines = order.lines.filter((line) => lineIds.includes(line.id));
    if (orderLines.length !== input.lines.length) throw new AppError("Receipt contains a line that does not belong to this purchase order", 400);

    const trackingVariants = await tx.productVariant.findMany({
      where: { id: { in: orderLines.map(line => line.productVariantId) } },
      include: { product: { include: { category: { select: { requiresBatchTracking: true, requiresExpiryTracking: true, requiresSerialTracking: true } } } } },
    });
    const trackingByVariant = new Map(trackingVariants.map(variant => [variant.id, variant.product.category]));
    for (const receivedLine of input.lines) {
      const poLine = orderLines.find(line => line.id === receivedLine.purchaseOrderLineId)!;
      const policy = trackingByVariant.get(poLine.productVariantId);
      if ((policy?.requiresBatchTracking || policy?.requiresExpiryTracking) && !receivedLine.batchNumber?.trim()) {
        throw new AppError(`A batch number is required for ${poLine.productVariantId}`, 400);
      }
      if (policy?.requiresExpiryTracking && !receivedLine.expiryDate) {
        throw new AppError(`An expiry date is required for ${poLine.productVariantId}`, 400);
      }
      if (receivedLine.expiryDate && receivedLine.expiryDate.getTime() <= Date.now() && receivedLine.acceptedQuantity > 0) {
        throw new AppError("Expired stock cannot be received as sellable goods", 409);
      }
      const acceptedSerials = receivedLine.acceptedSerialNumbers ?? [];
      const damagedSerials = receivedLine.damagedSerialNumbers ?? [];
      if (policy?.requiresSerialTracking && (acceptedSerials.length !== receivedLine.acceptedQuantity || damagedSerials.length !== receivedLine.damagedQuantity)) {
        throw new AppError("Provide one unique serial number for every accepted and damaged unit in this category", 400);
      }
      if ((acceptedSerials.length && acceptedSerials.length !== receivedLine.acceptedQuantity) || (damagedSerials.length && damagedSerials.length !== receivedLine.damagedQuantity)) {
        throw new AppError("Serial number counts must match their accepted and damaged quantities", 400);
      }
      const serials = [...acceptedSerials, ...damagedSerials];
      if (new Set(serials).size !== serials.length) throw new AppError("Serial numbers must be unique within a receipt line", 400);
    }

    // Enforce the purchase order's approved over-receipt tolerance before
    // creating any receipt, inventory balance, or stock movement.
    for (const receivedLine of input.lines) {
      const poLine = orderLines.find((line) => line.id === receivedLine.purchaseOrderLineId)!;
      const previouslyReceived = await tx.goodsReceiptLine.aggregate({
        where: { purchaseOrderLineId: poLine.id },
        _sum: { deliveredQuantity: true },
      });
      const maximumAllowed = Math.floor(
        poLine.orderedQuantity * (1 + Number(order.overReceiptTolerancePct) / 100),
      );
      if ((previouslyReceived._sum.deliveredQuantity ?? 0) + receivedLine.deliveredQuantity > maximumAllowed) {
        throw new AppError(
          "Received quantity exceeds the purchase order's approved tolerance",
          409,
          true,
          "OVER_RECEIPT_NOT_ALLOWED",
        );
      }
    }

    // Persist the receipt and its PO-cost snapshots before recording movements.
    // All writes remain inside this transaction and roll back together on failure.
    const receipt = await tx.goodsReceipt.create({
      data: {
        receiptNumber: input.receiptNumber,
        purchaseOrderId,
        receivedByStaffAccountId: staffAccountId,
        idempotencyKey: input.idempotencyKey,
        warehouseId: warehouse.id,
        receivingLocationId: receivingLocation.id,
        quarantineLocationId: quarantineLocation.id,
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        lines: {
          create: input.lines.map((line) => {
            const poLine = orderLines.find((item) => item.id === line.purchaseOrderLineId)!;
            return {
              purchaseOrderLineId: poLine.id,
              deliveredQuantity: line.deliveredQuantity,
              acceptedQuantity: line.acceptedQuantity,
              damagedQuantity: line.damagedQuantity,
              ...(line.batchNumber ? { batchNumber: line.batchNumber.trim() } : {}),
              ...(line.expiryDate ? { expiryDate: line.expiryDate } : {}),
              unitCost: poLine.unitCost,
              ...(line.damageReason !== undefined ? { damageReason: line.damageReason } : {}),
            };
          }),
        },
      },
      include: { lines: true },
    });

    for (const receivedLine of input.lines) {
      const poLine = orderLines.find((line) => line.id === receivedLine.purchaseOrderLineId)!;
      const receiptLine = receipt.lines.find(line => line.purchaseOrderLineId === poLine.id);
      if (!receiptLine) throw new AppError("Goods receipt line could not be resolved", 500);
      const batch = await tx.inventoryBatch.create({
        data: {
          productVariantId: poLine.productVariantId,
          sourceReceiptLineId: receiptLine.id,
          batchNumber: receivedLine.batchNumber?.trim() || input.receiptNumber,
          expiryDate: receivedLine.expiryDate ?? null,
          unitCost: poLine.unitCost,
          currency: poLine.currency,
        },
      });
      if (receivedLine.acceptedQuantity > 0) {
        await tx.inventoryBatchLocationBalance.create({
          data: { batchId: batch.id, locationId: receivingLocation.id, quantity: receivedLine.acceptedQuantity },
        });
      }
      if (receivedLine.damagedQuantity > 0) {
        await tx.inventoryBatchLocationBalance.create({
          data: { batchId: batch.id, locationId: quarantineLocation.id, quantity: receivedLine.damagedQuantity },
        });
      }
      const serialRows = [
        ...(receivedLine.acceptedSerialNumbers ?? []).map(serialNumber => ({ serialNumber, productVariantId: poLine.productVariantId, goodsReceiptLineId: receiptLine.id, batchId: batch.id, locationId: receivingLocation.id, status: "RECEIVING" as const })),
        ...(receivedLine.damagedSerialNumbers ?? []).map(serialNumber => ({ serialNumber, productVariantId: poLine.productVariantId, goodsReceiptLineId: receiptLine.id, batchId: batch.id, locationId: quarantineLocation.id, status: "QUARANTINED" as const })),
      ];
      if (serialRows.length) await tx.inventorySerialUnit.createMany({ data: serialRows });
      const inventory = await tx.inventory.upsert({
        where: { productVariantId: poLine.productVariantId },
        create: {
          productVariantId: poLine.productVariantId,
          quantity: 0,
          quarantineQuantity: receivedLine.damagedQuantity,
        },
        update: {
          quarantineQuantity: { increment: receivedLine.damagedQuantity },
        },
      });

      if (receivedLine.acceptedQuantity > 0) {
        await tx.inventoryLocationBalance.upsert({
          where: { locationId_productVariantId: { locationId: receivingLocation.id, productVariantId: poLine.productVariantId } },
          create: { locationId: receivingLocation.id, productVariantId: poLine.productVariantId, quantity: receivedLine.acceptedQuantity },
          update: { quantity: { increment: receivedLine.acceptedQuantity } },
        });
        await tx.inventoryLocationMovement.create({
          data: {
            productVariantId: poLine.productVariantId,
            destinationLocationId: receivingLocation.id,
            quantity: receivedLine.acceptedQuantity,
            movementType: "RECEIPT_STAGED",
            referenceType: "GOODS_RECEIPT",
            referenceId: receipt.id,
            actorStaffAccountId: staffAccountId,
            reason: "Accepted incoming stock staged for inspection and putaway",
          },
        });
      }
      if (receivedLine.damagedQuantity > 0) {
        await tx.inventoryLocationBalance.upsert({
          where: { locationId_productVariantId: { locationId: quarantineLocation.id, productVariantId: poLine.productVariantId } },
          create: { locationId: quarantineLocation.id, productVariantId: poLine.productVariantId, quantity: receivedLine.damagedQuantity },
          update: { quantity: { increment: receivedLine.damagedQuantity } },
        });
        await tx.inventoryLocationMovement.create({
          data: {
            productVariantId: poLine.productVariantId,
            destinationLocationId: quarantineLocation.id,
            quantity: receivedLine.damagedQuantity,
            movementType: "RECEIPT_QUARANTINED",
            referenceType: "GOODS_RECEIPT",
            referenceId: receipt.id,
            actorStaffAccountId: staffAccountId,
            reason: "Damaged incoming stock placed directly into quarantine",
          },
        });
      }

      await tx.stockMovement.create({
        data: {
          inventoryId: inventory.id,
          type: "STAGED",
          quantity: receivedLine.deliveredQuantity,
          reference: receipt.receiptNumber,
          reason: "Purchase order receipt recorded in receiving/quarantine locations; not yet sellable",
          notes: `Receiving staged: ${receivedLine.acceptedQuantity}; quarantined damaged: ${receivedLine.damagedQuantity}; ${receivedLine.damageReason ?? "No damage reported"}`,
        },
      });
    }

    const totals = await Promise.all(order.lines.map(async (line) => {
      const received = await tx.goodsReceiptLine.aggregate({
        where: { purchaseOrderLineId: line.id },
        _sum: { deliveredQuantity: true },
      });
      return (received._sum.deliveredQuantity ?? 0) >= line.orderedQuantity;
    }));
    const complete = totals.every(Boolean);
    const anyReceived = input.lines.length > 0 || order.status === "PARTIALLY_RECEIVED";
    await tx.purchaseOrder.update({
      where: { id: purchaseOrderId },
      data: { status: complete ? "RECEIVED" : anyReceived ? "PARTIALLY_RECEIVED" : "OPEN" },
    });

    await createAuditLog(tx, {
      staffAccountId,
      action: "WAREHOUSE_GOODS_RECEIVED",
      entity: "GoodsReceipt",
      entityId: receipt.id,
      newValues: {
        receiptNumber: receipt.receiptNumber,
        purchaseOrderId,
        lines: input.lines.map((line) => ({
          purchaseOrderLineId: line.purchaseOrderLineId,
          deliveredQuantity: line.deliveredQuantity,
          acceptedQuantity: line.acceptedQuantity,
          damagedQuantity: line.damagedQuantity,
        })),
      },
      ...auditMeta,
    });

    return { receipt, replayed: false };
  }, { timeout: 30_000 });
}


export async function inspectGoods(
  goodsReceiptId: string,
  input: InspectGoodsInput,
  staffAccountId: string,
) {
  return prisma.$transaction(async (tx) => {
    const replay = await tx.goodsInspection.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      include: { lines: true },
    });
    if (replay) {
      if (replay.goodsReceiptId !== goodsReceiptId) throw new AppError("Idempotency key was used for another receipt", 409);
      return { inspection: replay, replayed: true };
    }

    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM goods_receipts WHERE id = ${goodsReceiptId}::uuid FOR UPDATE
    `;
    if (!locked.length) throw new AppError("Goods receipt not found", 404);
    const replayAfterLock = await tx.goodsInspection.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      include: { lines: true },
    });
    if (replayAfterLock) {
      if (replayAfterLock.goodsReceiptId !== goodsReceiptId) throw new AppError("Idempotency key was used for another receipt", 409);
      return { inspection: replayAfterLock, replayed: true };
    }

    const receipt = await tx.goodsReceipt.findUnique({
      where: { id: goodsReceiptId },
      include: { lines: { include: { purchaseOrderLine: true } } },
    });
    if (!receipt?.warehouseId || !receipt.receivingLocationId) throw new AppError("Receipt has no assigned warehouse staging location", 409);
    await assertWarehouseStaffAccess(tx, receipt.warehouseId, staffAccountId);

    const inspection = await tx.goodsInspection.create({
      data: {
        reference: input.reference,
        goodsReceiptId,
        inspectedByStaffAccountId: staffAccountId,
        idempotencyKey: input.idempotencyKey,
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
    });

    for (const item of input.lines) {
      const receiptLine = receipt.lines.find((line) => line.id === item.goodsReceiptLineId);
      if (!receiptLine) throw new AppError("Inspection line does not belong to this receipt", 400);
      const previous = await tx.goodsInspectionLine.aggregate({
        where: { goodsReceiptLineId: receiptLine.id },
        _sum: { inspectedQuantity: true },
      });
      const alreadyInspected = previous._sum.inspectedQuantity ?? 0;
      if (alreadyInspected + item.inspectedQuantity > receiptLine.acceptedQuantity) {
        throw new AppError("Inspection quantity exceeds accepted units received for this line", 409, true, "INSPECTION_QUANTITY_EXCEEDED");
      }

      await tx.goodsInspectionLine.create({
        data: {
          goodsInspectionId: inspection.id,
          goodsReceiptLineId: receiptLine.id,
          inspectedQuantity: item.inspectedQuantity,
          acceptedQuantity: item.acceptedQuantity,
          rejectedQuantity: item.rejectedQuantity,
          ...(item.reason !== undefined ? { reason: item.reason } : {}),
        },
      });

      const variantId = receiptLine.purchaseOrderLine.productVariantId;
      if (item.rejectedQuantity > 0) {
        const trackingPolicy = await tx.productVariant.findUnique({
          where: { id: variantId },
          select: { product: { select: { category: { select: { requiresSerialTracking: true } } } } },
        });
        if (trackingPolicy?.product.category.requiresSerialTracking) {
          const rejectedSerials = item.rejectedSerialNumbers ?? [];
          if (rejectedSerials.length !== item.rejectedQuantity || new Set(rejectedSerials).size !== rejectedSerials.length) {
            throw new AppError("Provide the exact serial numbers for rejected serial-tracked units", 400);
          }
          const serialUnits = await tx.inventorySerialUnit.findMany({
            where: { goodsReceiptLineId: receiptLine.id, locationId: receipt.receivingLocationId, status: "RECEIVING", serialNumber: { in: rejectedSerials } },
            select: { id: true },
          });
          if (serialUnits.length !== rejectedSerials.length) throw new AppError("One or more rejected serial numbers are not staged at this receiving location", 409);
          await tx.inventorySerialUnit.updateMany({
            where: { id: { in: serialUnits.map(unit => unit.id) } },
            data: { locationId: receipt.quarantineLocationId, status: "QUARANTINED" },
          });
        }
        const batch = await tx.inventoryBatch.findUnique({ where: { sourceReceiptLineId: receiptLine.id } });
        if (!batch) throw new AppError("Receipt batch is missing; reconcile the receipt before inspection", 409);
        const batchMoved = await tx.inventoryBatchLocationBalance.updateMany({
          where: { batchId: batch.id, locationId: receipt.receivingLocationId, quantity: { gte: item.rejectedQuantity } },
          data: { quantity: { decrement: item.rejectedQuantity } },
        });
        if (batchMoved.count !== 1) throw new AppError("Receiving batch balance is inconsistent", 409);
        await tx.inventoryBatchLocationBalance.upsert({
          where: { batchId_locationId: { batchId: batch.id, locationId: receipt.quarantineLocationId! } },
          create: { batchId: batch.id, locationId: receipt.quarantineLocationId!, quantity: item.rejectedQuantity },
          update: { quantity: { increment: item.rejectedQuantity } },
        });
        const moved = await tx.inventoryLocationBalance.updateMany({
          where: { locationId: receipt.receivingLocationId, productVariantId: variantId, quantity: { gte: item.rejectedQuantity } },
          data: { quantity: { decrement: item.rejectedQuantity } },
        });
        if (moved.count !== 1) throw new AppError("Receiving location balance is inconsistent", 409);
        const quarantine = receipt.quarantineLocationId
          ? await tx.warehouseLocation.findUnique({ where: { id: receipt.quarantineLocationId } })
          : null;
        if (!quarantine?.isActive || quarantine.type !== "QUARANTINE" || quarantine.warehouseId !== receipt.warehouseId) {
          throw new AppError("The receipt quarantine location is no longer eligible", 409);
        }
        await tx.inventoryLocationBalance.upsert({
          where: { locationId_productVariantId: { locationId: quarantine.id, productVariantId: variantId } },
          create: { locationId: quarantine.id, productVariantId: variantId, quantity: item.rejectedQuantity },
          update: { quantity: { increment: item.rejectedQuantity } },
        });
        await tx.inventoryLocationMovement.create({
          data: {
            productVariantId: variantId,
            sourceLocationId: receipt.receivingLocationId,
            destinationLocationId: quarantine.id,
            quantity: item.rejectedQuantity,
            movementType: "INSPECTION_REJECTED",
            referenceType: "GOODS_INSPECTION",
            referenceId: inspection.id,
            actorStaffAccountId: staffAccountId,
            reason: "Rejected units transferred from receiving to quarantine",
          },
        });
        await tx.inventory.update({
          where: { productVariantId: variantId },
          data: { quarantineQuantity: { increment: item.rejectedQuantity } },
        });
      }
      if (item.acceptedQuantity > 0) {
        await tx.putawayTask.create({
          data: {
            reference: `PUT-${randomUUID()}`,
            goodsReceiptLineId: receiptLine.id,
            warehouseId: receipt.warehouseId,
            sourceLocationId: receipt.receivingLocationId,
            eligibleQuantity: item.acceptedQuantity,
          },
        });
      }

      const inspectedTotal = alreadyInspected + item.inspectedQuantity;
      const receiptLineInspectionTotal = await tx.goodsInspectionLine.aggregate({
        where: { goodsReceiptLineId: receiptLine.id },
        _sum: { inspectedQuantity: true },
      });
      const total = receiptLineInspectionTotal._sum.inspectedQuantity ?? inspectedTotal;
      const rejectedTotal = await tx.goodsInspectionLine.aggregate({
        where: { goodsReceiptLineId: receiptLine.id },
        _sum: { rejectedQuantity: true },
      });
      const rejectedQuantity = rejectedTotal._sum.rejectedQuantity ?? 0;
      const acceptedTotal = await tx.goodsInspectionLine.aggregate({
        where: { goodsReceiptLineId: receiptLine.id },
        _sum: { acceptedQuantity: true },
      });
      const status = total < receiptLine.acceptedQuantity
        ? "PARTIAL"
        : (acceptedTotal._sum.acceptedQuantity ?? 0) === 0
          ? "FAILED"
          : rejectedQuantity > 0 ? "PARTIALLY_ACCEPTED" : "PASSED";
      await tx.goodsReceiptLine.update({ where: { id: receiptLine.id }, data: { inspectionStatus: status } });
    }

    await createAuditLog(tx, {
      staffAccountId,
      action: "WAREHOUSE_GOODS_INSPECTED",
      entity: "GoodsInspection",
      entityId: inspection.id,
      newValues: {
        goodsReceiptId,
        lines: input.lines.map((line) => ({
          goodsReceiptLineId: line.goodsReceiptLineId,
          inspectedQuantity: line.inspectedQuantity,
          acceptedQuantity: line.acceptedQuantity,
          rejectedQuantity: line.rejectedQuantity,
        })),
      },
    });
    return { inspection: await tx.goodsInspection.findUnique({ where: { id: inspection.id }, include: { lines: true } }), replayed: false };
  }, { timeout: 30_000 });
}

export async function listGoodsReceipts(staffAccountId: string) {
  const warehouseIds = await getAccessibleWarehouseIds(prisma, staffAccountId);
  return prisma.goodsReceipt.findMany({
    where: { warehouseId: { in: warehouseIds } },
    orderBy: { receivedAt: "desc" },
    take: 100,
    include: {
      warehouse: { select: { id: true, code: true, name: true } },
      purchaseOrder: { select: { id: true, reference: true, supplierName: true, status: true } },
      receivedBy: { select: { id: true, firstName: true, lastName: true } },
      lines: {
        include: {
          purchaseOrderLine: {
            include: { productVariant: { include: { product: { select: { name: true, category: { select: { requiresSerialTracking: true } } } } } } },
          },
          serialUnits: { select: { serialNumber: true, status: true } },
          inspectionLines: { include: { goodsInspection: { select: { id: true, reference: true, inspectedAt: true } } } },
        },
      },
      inspections: { orderBy: { inspectedAt: "desc" }, include: { lines: true } },
    },
  });
}


export async function listGoodsInspections(staffAccountId: string) {
  const warehouseIds = await getAccessibleWarehouseIds(prisma, staffAccountId);
  const where = { goodsReceipt: { warehouseId: { in: warehouseIds } } };
  const [inspections, total] = await prisma.$transaction([
    prisma.goodsInspection.findMany({
      where,
      orderBy: [{ inspectedAt: "desc" }, { id: "desc" }],
      take: 500,
      include: {
        inspectedBy: { select: { id: true, firstName: true, lastName: true } },
        goodsReceipt: {
          include: {
            warehouse: { select: { id: true, code: true, name: true } },
            purchaseOrder: { select: { id: true, reference: true, supplierName: true } },
          },
        },
        lines: {
          include: {
            goodsReceiptLine: {
              include: {
                purchaseOrderLine: {
                  include: {
                    productVariant: {
                      include: { product: { select: { name: true } } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    }),
    prisma.goodsInspection.count({ where }),
  ]);
  return { inspections, total, limit: 500, hasMore: total > inspections.length };
}

export async function listPutawayTasks(staffAccountId: string, status?: "PENDING" | "IN_PROGRESS" | "PARTIALLY_COMPLETED" | "COMPLETED" | "CANCELLED") {
  const warehouseIds = await getAccessibleWarehouseIds(prisma, staffAccountId);
  return prisma.putawayTask.findMany({
    where: {
      warehouseId: { in: warehouseIds },
      ...(status ? { status } : { status: { in: ["PENDING", "IN_PROGRESS", "PARTIALLY_COMPLETED"] } }),
    },
    orderBy: { createdAt: "asc" },
    include: {
      goodsReceiptLine: { include: { goodsReceipt: { select: { receiptNumber: true, warehouseId: true } }, purchaseOrderLine: { include: { productVariant: { include: { product: { select: { name: true } } } } } } } },
      sourceLocation: true,
      movements: { orderBy: { movedAt: "desc" }, include: { destinationLocation: true } },
    },
  });
}

export async function completePutaway(
  taskId: string,
  input: { destinationLocationId: string; quantity: number; idempotencyKey: string },
  staffAccountId: string,
) {
  return prisma.$transaction(async (tx) => {
    const replay = await tx.putawayMovement.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (replay) {
      if (replay.putawayTaskId !== taskId) throw new AppError("Idempotency key was used for another putaway task", 409);
      return { movement: replay, replayed: true };
    }
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM putaway_tasks WHERE id = ${taskId}::uuid FOR UPDATE
    `;
    if (!locked.length) throw new AppError("Putaway task not found", 404);
    const replayAfterLock = await tx.putawayMovement.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (replayAfterLock) {
      if (replayAfterLock.putawayTaskId !== taskId) throw new AppError("Idempotency key was used for another putaway task", 409);
      return { movement: replayAfterLock, replayed: true };
    }
    const task = await tx.putawayTask.findUnique({
      where: { id: taskId },
      include: { goodsReceiptLine: { include: { purchaseOrderLine: true, goodsReceipt: { select: { receiptNumber: true } } } } },
    });
    if (!task || task.status === "CANCELLED") throw new AppError("Putaway task is not active", 409);
    await assertWarehouseStaffAccess(tx, task.warehouseId, staffAccountId);
    const remaining = task.eligibleQuantity - task.movedQuantity;
    if (input.quantity > remaining) throw new AppError("Putaway quantity exceeds the remaining eligible quantity", 409);
    const destination = await tx.warehouseLocation.findUnique({ where: { id: input.destinationLocationId } });
    if (!destination?.isActive || destination.type !== "STORAGE" || destination.warehouseId !== task.warehouseId) {
      throw new AppError("Destination must be an active storage location in the task warehouse", 400);
    }
    const variantId = task.goodsReceiptLine.purchaseOrderLine.productVariantId;
    const source = await tx.inventoryLocationBalance.updateMany({
      where: { locationId: task.sourceLocationId, productVariantId: variantId, quantity: { gte: input.quantity } },
      data: { quantity: { decrement: input.quantity } },
    });
    if (source.count !== 1) throw new AppError("Receiving location does not contain enough staged stock", 409);
    await tx.inventoryLocationBalance.upsert({
      where: { locationId_productVariantId: { locationId: destination.id, productVariantId: variantId } },
      create: { locationId: destination.id, productVariantId: variantId, quantity: input.quantity },
      update: { quantity: { increment: input.quantity } },
    });
    const inventory = await tx.inventory.update({
      where: { productVariantId: variantId },
      data: { quantity: { increment: input.quantity } },
    });
    const receiptLine = task.goodsReceiptLine;
    const batch = await tx.inventoryBatch.findUnique({ where: { sourceReceiptLineId: receiptLine.id } });
    if (!batch) throw new AppError("Receipt batch is missing; reconcile the receipt before putaway", 409);
    const sourceBatch = await tx.inventoryBatchLocationBalance.updateMany({
      where: { batchId: batch.id, locationId: task.sourceLocationId, quantity: { gte: input.quantity } },
      data: { quantity: { decrement: input.quantity } },
    });
    if (sourceBatch.count !== 1) throw new AppError("Receipt batch does not cover the staged putaway quantity", 409);
    await tx.inventoryBatchLocationBalance.upsert({
      where: { batchId_locationId: { batchId: batch.id, locationId: destination.id } },
      create: { batchId: batch.id, locationId: destination.id, quantity: input.quantity },
      update: { quantity: { increment: input.quantity } },
    });
    const serialPolicy = await tx.productVariant.findUnique({
      where: { id: variantId },
      select: { product: { select: { category: { select: { requiresSerialTracking: true } } } } },
    });
    const serialUnits = await tx.inventorySerialUnit.findMany({
      where: { goodsReceiptLineId: receiptLine.id, locationId: task.sourceLocationId, status: "RECEIVING" },
      orderBy: { serialNumber: "asc" },
      take: input.quantity,
      select: { id: true },
    });
    const remainingSerialCount = await tx.inventorySerialUnit.count({
      where: { goodsReceiptLineId: receiptLine.id, locationId: task.sourceLocationId, status: "RECEIVING" },
    });
    if ((serialPolicy?.product.category.requiresSerialTracking || remainingSerialCount > 0) && serialUnits.length !== input.quantity) {
      throw new AppError("Serial-tracked receipt units are missing serial records; putaway cannot continue", 409);
    }
    if (serialUnits.length) {
      await tx.inventorySerialUnit.updateMany({
        where: { id: { in: serialUnits.map(unit => unit.id) } },
        data: { locationId: destination.id, batchId: batch.id, status: "AVAILABLE" },
      });
    }
    await tx.inventoryLocationMovement.create({
      data: {
        productVariantId: variantId,
        sourceLocationId: task.sourceLocationId,
        destinationLocationId: destination.id,
        quantity: input.quantity,
        movementType: "PUTAWAY",
        referenceType: "PUTAWAY_TASK",
        referenceId: task.id,
        idempotencyKey: input.idempotencyKey,
        actorStaffAccountId: staffAccountId,
        reason: "Inspection-cleared stock moved into sellable storage",
      },
    });
    const movement = await tx.putawayMovement.create({
      data: {
        putawayTaskId: task.id,
        sourceLocationId: task.sourceLocationId,
        destinationLocationId: destination.id,
        movedByStaffAccountId: staffAccountId,
        quantity: input.quantity,
        idempotencyKey: input.idempotencyKey,
      },
    });
    const movedQuantity = task.movedQuantity + input.quantity;
    await tx.putawayTask.update({
      where: { id: task.id },
      data: { movedQuantity, status: movedQuantity === task.eligibleQuantity ? "COMPLETED" : "PARTIALLY_COMPLETED" },
    });
    await tx.stockMovement.create({
      data: {
        inventoryId: inventory.id,
        type: "RECEIVED",
        quantity: input.quantity,
        reference: task.reference,
        reason: "Inspection-cleared stock released to sellable inventory through putaway",
        notes: `From ${task.sourceLocationId} to ${destination.code}; putaway movement ${movement.id}`,
      },
    });
    await createAuditLog(tx, {
      staffAccountId,
      action: "WAREHOUSE_PUTAWAY_COMPLETED",
      entity: "PutawayMovement",
      entityId: movement.id,
      newValues: {
        taskId: task.id,
        sourceLocationId: task.sourceLocationId,
        destinationLocationId: destination.id,
        quantity: input.quantity,
        inventoryQuantity: inventory.quantity,
      },
    });
    return { movement, replayed: false };
  }, { timeout: 30_000 });
}


export async function listWarehouses(staffAccountId: string) {
  const warehouseIds = await getAccessibleWarehouseIds(prisma, staffAccountId);
  return prisma.warehouse.findMany({
    where: { id: { in: warehouseIds }, isActive: true },
    orderBy: { name: "asc" },
    include: { locations: { where: { isActive: true }, orderBy: [{ type: "asc" }, { code: "asc" }] } },
  });
}

export async function createWarehouse(input: { code: string; name: string }, staffAccountId: string) {
  return prisma.$transaction(async (tx) => {
    const warehouse = await tx.warehouse.create({ data: { code: input.code.toUpperCase(), name: input.name } });
    await createAuditLog(tx, { staffAccountId, action: "WAREHOUSE_CREATED", entity: "Warehouse", entityId: warehouse.id, newValues: { code: warehouse.code, name: warehouse.name } });
    return warehouse;
  });
}

export async function createWarehouseLocation(
  warehouseId: string,
  input: { code: string; name: string; type: "RECEIVING" | "STORAGE" | "QUARANTINE"; parentId?: string },
  staffAccountId: string,
) {
  return prisma.$transaction(async (tx) => {
    const warehouse = await tx.warehouse.findUnique({ where: { id: warehouseId } });
    if (!warehouse?.isActive) throw new AppError("Warehouse is not active", 404);
    await assertWarehouseStaffAccess(tx, warehouseId, staffAccountId);
    if (input.parentId) {
      const parent = await tx.warehouseLocation.findUnique({ where: { id: input.parentId } });
      if (!parent || parent.warehouseId !== warehouseId || !parent.isActive) {
        throw new AppError("Parent location must be active and belong to the selected warehouse", 400);
      }
    }
    const location = await tx.warehouseLocation.create({
      data: {
        warehouseId,
        code: input.code.toUpperCase(),
        name: input.name,
        type: input.type,
        ...(input.parentId ? { parentId: input.parentId } : {}),
      },
    });
    await createAuditLog(tx, { staffAccountId, action: "WAREHOUSE_LOCATION_CREATED", entity: "WarehouseLocation", entityId: location.id, newValues: { warehouseId, code: location.code, name: location.name, type: location.type, parentId: location.parentId } });
    return location;
  });
}



export async function listWarehouseDirectory(staffAccountId: string) {
  const warehouseIds = await getAccessibleWarehouseIds(prisma, staffAccountId, undefined, true);
  return prisma.warehouse.findMany({
    where: { id: { in: warehouseIds } },
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    include: { locations: { orderBy: [{ type: "asc" }, { code: "asc" }] } },
  });
}

export async function updateWarehouse(warehouseId: string, input: { name?: string | undefined; isActive?: boolean | undefined }, staffAccountId: string) {
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM warehouses WHERE id = ${warehouseId}::uuid FOR UPDATE`;
    const current = await tx.warehouse.findUnique({ where: { id: warehouseId } });
    if (!current) throw new AppError("Warehouse not found", 404);
    await assertWarehouseStaffAccess(tx, warehouseId, staffAccountId);
    if (input.isActive === false && current.isActive) {
      const [stock, batches, serialUnits, transfers, assignments, activeLocations] = await Promise.all([
        tx.inventoryLocationBalance.count({ where: { quantity: { gt: 0 }, location: { warehouseId } } }),
        tx.inventoryBatchLocationBalance.count({ where: { quantity: { gt: 0 }, location: { warehouseId } } }),
        tx.inventorySerialUnit.count({ where: { location: { is: { warehouseId } }, status: { in: ["RECEIVING", "RESERVED", "AVAILABLE", "QUARANTINED", "IN_TRANSIT"] } } }),
        tx.inventoryTransfer.count({ where: { status: "IN_TRANSIT", OR: [{ sourceWarehouseId: warehouseId }, { destinationWarehouseId: warehouseId }] } }),
        tx.warehouseStaffAssignment.count({ where: { warehouseId, isActive: true } }),
        tx.warehouseLocation.count({ where: { warehouseId, isActive: true } }),
      ]);
      if (stock || batches || serialUnits || transfers || assignments || activeLocations) {
        throw new AppError("Deactivate or move stock, transfers, staff assignments and locations before deactivating this warehouse", 409);
      }
    }
    const updated = await tx.warehouse.update({
      where: { id: warehouseId },
      data: { ...(input.name !== undefined ? { name: input.name.trim() } : {}), ...(input.isActive !== undefined ? { isActive: input.isActive } : {}) },
    });
    await createAuditLog(tx, { staffAccountId, action: "WAREHOUSE_UPDATED", entity: "Warehouse", entityId: warehouseId, oldValues: { name: current.name, isActive: current.isActive }, newValues: { name: updated.name, isActive: updated.isActive } });
    return updated;
  });
}

export async function updateWarehouseLocation(warehouseId: string, locationId: string, input: { name?: string | undefined; isActive?: boolean | undefined; parentId?: string | null | undefined }, staffAccountId: string) {
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM warehouse_locations WHERE id = ${locationId}::uuid FOR UPDATE`;
    const current = await tx.warehouseLocation.findUnique({ where: { id: locationId } });
    if (!current || current.warehouseId !== warehouseId) throw new AppError("Warehouse location not found", 404);
    await assertWarehouseStaffAccess(tx, warehouseId, staffAccountId);
    if (input.parentId !== undefined && input.parentId !== null) {
      let parent = await tx.warehouseLocation.findUnique({ where: { id: input.parentId } });
      if (!parent || parent.warehouseId !== warehouseId || !parent.isActive || parent.id === locationId) {
        throw new AppError("Parent location must be active, belong to this warehouse and not be the location itself", 400);
      }
      const visitedParents = new Set<string>();
      while (parent) {
        if (parent.id === locationId || visitedParents.has(parent.id)) throw new AppError("Location hierarchy cannot contain a cycle", 400);
        visitedParents.add(parent.id);
        parent = parent.parentId ? await tx.warehouseLocation.findUnique({ where: { id: parent.parentId } }) : null;
      }
    }
    if (input.isActive === false && current.isActive) {
      const [balances, batchBalances, serialUnits, allocations, transfers, children] = await Promise.all([
        tx.inventoryLocationBalance.count({ where: { locationId, quantity: { gt: 0 } } }),
        tx.inventoryBatchLocationBalance.count({ where: { locationId, quantity: { gt: 0 } } }),
        tx.inventorySerialUnit.count({ where: { locationId, status: { in: ["RECEIVING", "AVAILABLE", "QUARANTINED"] } } }),
        tx.$queryRaw<Array<{ count: number }>>`SELECT COUNT(*)::int AS count FROM inventory_reservation_allocations a JOIN inventory_reservations r ON r.id = a."reservationId" WHERE a."locationId" = ${locationId}::uuid AND a."pickedQuantity" < a.quantity AND r.status IN ('PENDING','CONFIRMED')`,
        tx.inventoryTransferLine.count({ where: { OR: [{ sourceLocationId: locationId }, { destinationLocationId: locationId }], transfer: { status: "IN_TRANSIT" } } }),
        tx.warehouseLocation.count({ where: { parentId: locationId, isActive: true } }),
      ]);
      if (balances || batchBalances || serialUnits || Number(allocations[0]?.count ?? 0) > 0 || transfers || children) {
        throw new AppError("Move stock, resolve reservations and transfers, and deactivate child locations before deactivating this location", 409);
      }
    }
    const updated = await tx.warehouseLocation.update({
      where: { id: locationId },
      data: {
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.parentId !== undefined ? { parentId: input.parentId } : {}),
      },
    });
    await createAuditLog(tx, { staffAccountId, action: "WAREHOUSE_LOCATION_UPDATED", entity: "WarehouseLocation", entityId: locationId, oldValues: { name: current.name, isActive: current.isActive, parentId: current.parentId }, newValues: { name: updated.name, isActive: updated.isActive, parentId: updated.parentId } });
    return updated;
  });
}

export async function approvePurchaseOrder(purchaseOrderId: string, staffAccountId: string) {
  return prisma.$transaction(async tx => {
    const locked = await tx.$queryRaw<Array<{id:string}>>`SELECT id FROM purchase_orders WHERE id = ${purchaseOrderId}::uuid FOR UPDATE`;
    if (!locked.length) throw new AppError("Purchase order not found",404);
    const order = await tx.purchaseOrder.findUnique({where:{id:purchaseOrderId},include:{lines:true}});
    if (!order) throw new AppError("Purchase order not found",404);
    if (order.status !== "DRAFT" || !order.lines.length) throw new AppError("Only a non-empty draft purchase order can be approved",409);
    const updated = await tx.purchaseOrder.update({where:{id:purchaseOrderId},data:{status:"APPROVED",approvedAt:new Date(),approvedByStaffAccountId:staffAccountId}});
    await createAuditLog(tx,{staffAccountId,action:"PURCHASE_ORDER_APPROVED",entity:"PurchaseOrder",entityId:purchaseOrderId,oldValues:{status:"DRAFT"},newValues:{status:"APPROVED",reference:order.reference}});
    return updated;
  },{timeout:30000});
}

export async function updatePurchaseOrder(purchaseOrderId:string, input: {
 supplierId?:string | undefined; supplierReference?:string | null | undefined; currency?:string | undefined; notes?:string | null | undefined;
 expectedDeliveryDate?:Date | null | undefined; paymentTerms?:string | null | undefined;
 lines?:Array<{productVariantId:string;orderedQuantity:number;unitCost:string}> | undefined;
}, staffAccountId:string) {
 return prisma.$transaction(async tx=>{
  const locked=await tx.$queryRaw<Array<{id:string}>>`SELECT id FROM purchase_orders WHERE id = ${purchaseOrderId}::uuid FOR UPDATE`;
  if(!locked.length)throw new AppError("Purchase order not found",404);
  const order=await tx.purchaseOrder.findUnique({where:{id:purchaseOrderId},include:{lines:true,receipts:{select:{id:true}}}});
  if(!order)throw new AppError("Purchase order not found",404);
  if(order.status!=="DRAFT"||order.receipts.length)throw new AppError("Only draft purchase orders without receipts can be edited",409);

  const data:any={};
  let supplierDefaultCurrency:string|undefined;
  if(input.supplierId!==undefined){
   const supplier=await tx.supplier.findFirst({where:{id:input.supplierId,isActive:true},select:{id:true,name:true,paymentTerms:true,defaultCurrency:true}});
   if(!supplier)throw new AppError("Active supplier not found",404);
   data.supplierId=supplier.id;
   data.supplierName=supplier.name;
   supplierDefaultCurrency=supplier.defaultCurrency??undefined;
   if(input.paymentTerms===undefined)data.paymentTerms=supplier.paymentTerms;
  }
  if(input.supplierReference!==undefined)data.supplierReference=input.supplierReference;
  if(input.currency!==undefined)data.currency=input.currency.toUpperCase();
  if(input.notes!==undefined)data.notes=input.notes;
  if(input.expectedDeliveryDate!==undefined)data.expectedDeliveryDate=input.expectedDeliveryDate;
  if(input.paymentTerms!==undefined)data.paymentTerms=input.paymentTerms;

  const effectiveCurrency=(input.currency??supplierDefaultCurrency??order.currency).toUpperCase();
  if(input.lines){
   const variants=await tx.productVariant.findMany({where:{id:{in:input.lines.map(x=>x.productVariantId)}},select:{id:true}});
   if(variants.length!==input.lines.length)throw new AppError("One or more product variants were not found",404);
   await tx.purchaseOrderLine.deleteMany({where:{purchaseOrderId}});
   data.lines={create:input.lines.map(line=>({productVariantId:line.productVariantId,orderedQuantity:line.orderedQuantity,unitCost:new Prisma.Decimal(line.unitCost),currency:effectiveCurrency}))};
  }else if(input.currency!==undefined||supplierDefaultCurrency){
   await tx.purchaseOrderLine.updateMany({where:{purchaseOrderId},data:{currency:effectiveCurrency}});
  }

  const updated=await tx.purchaseOrder.update({where:{id:purchaseOrderId},data,include:{lines:true}});
  await createAuditLog(tx,{
   staffAccountId,action:"PURCHASE_ORDER_UPDATED",entity:"PurchaseOrder",entityId:purchaseOrderId,
   oldValues:{supplierId:order.supplierId,supplierName:order.supplierName,supplierReference:order.supplierReference,currency:order.currency,notes:order.notes,expectedDeliveryDate:order.expectedDeliveryDate?.toISOString()??null,paymentTerms:order.paymentTerms,lineCount:order.lines.length},
   newValues:{supplierId:updated.supplierId,supplierName:updated.supplierName,supplierReference:updated.supplierReference,currency:updated.currency,notes:updated.notes,expectedDeliveryDate:updated.expectedDeliveryDate?.toISOString()??null,paymentTerms:updated.paymentTerms,lineCount:updated.lines.length},
  });
  return updated;
 },{timeout:30000});
}

export async function cancelPurchaseOrder(purchaseOrderId:string,reason:string,staffAccountId:string) {
 return prisma.$transaction(async tx=>{
  const locked=await tx.$queryRaw<Array<{id:string}>>`SELECT id FROM purchase_orders WHERE id = ${purchaseOrderId}::uuid FOR UPDATE`;
  if(!locked.length)throw new AppError("Purchase order not found",404);
  const order=await tx.purchaseOrder.findUnique({where:{id:purchaseOrderId},include:{receipts:{select:{id:true}}}});
  if(!order)throw new AppError("Purchase order not found",404);
  if(!["DRAFT","APPROVED","OPEN"].includes(order.status)||order.receipts.length)throw new AppError("Purchase order cannot be cancelled after receiving has started",409);
  const updated=await tx.purchaseOrder.update({where:{id:purchaseOrderId},data:{status:"CANCELLED",cancelledAt:new Date(),cancellationReason:reason}});
  await createAuditLog(tx,{staffAccountId,action:"PURCHASE_ORDER_CANCELLED",entity:"PurchaseOrder",entityId:purchaseOrderId,oldValues:{status:order.status},newValues:{status:"CANCELLED",reason}});
  return updated;
 },{timeout:30000});
}


export async function listQuarantineBalances(staffAccountId: string) {
 const warehouseIds = await getAccessibleWarehouseIds(prisma, staffAccountId);
 return prisma.inventoryLocationBalance.findMany({
  where:{quantity:{gt:0},location:{type:"QUARANTINE",isActive:true,warehouseId:{in:warehouseIds}}},
  orderBy:[{location:{warehouse:{name:"asc"}}},{productVariant:{product:{name:"asc"}}}],
  include:{location:{include:{warehouse:{select:{id:true,name:true,code:true}}}},productVariant:{select:{id:true,sku:true,name:true,product:{select:{name:true}}}}}
 });
}

export async function disposeQuarantine(input:{
 reference:string;idempotencyKey:string;productVariantId:string;warehouseId:string;quarantineLocationId:string;
 destinationLocationId?:string | undefined;type:"RELEASE"|"WRITE_OFF";quantity:number;reason:string;
},staffAccountId:string){
 return prisma.$transaction(async tx=>{
  const prior=await tx.quarantineDisposition.findUnique({where:{idempotencyKey:input.idempotencyKey}});
  if(prior){if(prior.reference!==input.reference)throw new AppError("Idempotency key was used for another disposition",409);return {disposition:prior,replayed:true};}
  const location=await tx.warehouseLocation.findUnique({where:{id:input.quarantineLocationId}});
  if(!location?.isActive||location.type!=="QUARANTINE"||location.warehouseId!==input.warehouseId)throw new AppError("Select an active quarantine location in the selected warehouse",400);
  await assertWarehouseStaffAccess(tx,input.warehouseId,staffAccountId);
  const variant=await tx.productVariant.findUnique({where:{id:input.productVariantId},select:{id:true}});
  if(!variant)throw new AppError("Product variant not found",404);
  let destination:any=null;
  if(input.type==="RELEASE"){
   destination=await tx.warehouseLocation.findUnique({where:{id:input.destinationLocationId!}});
   if(!destination?.isActive||destination.type!=="STORAGE"||destination.warehouseId!==input.warehouseId)throw new AppError("Release destination must be active storage in the same warehouse",400);
  }
  const locked=await tx.inventoryLocationBalance.updateMany({where:{locationId:location.id,productVariantId:variant.id,quantity:{gte:input.quantity}},data:{quantity:{decrement:input.quantity}}});
  if(locked.count!==1)throw new AppError("Quarantine location does not contain enough units",409);
  const inventory=await tx.inventory.updateMany({where:{productVariantId:variant.id,quarantineQuantity:{gte:input.quantity}},data:{quarantineQuantity:{decrement:input.quantity},...(input.type==="RELEASE"?{quantity:{increment:input.quantity}}:{})}});
  if(inventory.count!==1)throw new AppError("Aggregate quarantine balance is insufficient or missing",409);
  const batchBalances = await tx.inventoryBatchLocationBalance.findMany({
   where: { locationId: location.id, quantity: { gt: 0 }, batch: { productVariantId: variant.id } },
   include: { batch: true },
   orderBy: [{ batch: { expiryDate: "asc" } }, { batch: { receivedAt: "asc" } }, { batchId: "asc" }],
  });
  let batchRemaining = input.quantity;
  const movedByBatch = new Map<string, number>();
  for (const batchBalance of batchBalances) {
   if (!batchRemaining) break;
   const moved = Math.min(batchBalance.quantity, batchRemaining);
   const claimed = await tx.inventoryBatchLocationBalance.updateMany({
    where: { id: batchBalance.id, quantity: { gte: moved } },
    data: { quantity: { decrement: moved } },
   });
   if (claimed.count !== 1) throw new AppError("Quarantine batch balance changed during disposition", 409);
   movedByBatch.set(batchBalance.batchId, moved);
   if (destination) {
    await tx.inventoryBatchLocationBalance.upsert({
     where: { batchId_locationId: { batchId: batchBalance.batchId, locationId: destination.id } },
     create: { batchId: batchBalance.batchId, locationId: destination.id, quantity: moved },
     update: { quantity: { increment: moved } },
    });
   }
   batchRemaining -= moved;
  }
  const serialPolicy = await tx.productVariant.findUnique({
   where: { id: variant.id },
   select: { product: { select: { category: { select: { requiresBatchTracking: true, requiresExpiryTracking: true, requiresSerialTracking: true } } } } },
  });
  if (batchRemaining > 0 && (serialPolicy?.product.category.requiresBatchTracking || serialPolicy?.product.category.requiresExpiryTracking || serialPolicy?.product.category.requiresSerialTracking)) {
   throw new AppError("Quarantined tracked stock has no matching batch balance; reconcile its batch before disposition", 409);
  }
  if (batchRemaining > 0) {
   await applyFifoLocationDelta(tx, {
    locationId: destination?.id ?? location.id,
    productVariantId: variant.id,
    delta: destination ? batchRemaining : -batchRemaining,
    reference: "QUARANTINE-" + input.reference,
   });
  }
  for (const [batchId, moved] of movedByBatch) {
   const serialUnits = await tx.inventorySerialUnit.findMany({
    where: { productVariantId: variant.id, batchId, locationId: location.id, status: "QUARANTINED" },
    orderBy: { serialNumber: "asc" },
    take: moved,
    select: { id: true },
   });
   if (serialPolicy?.product.category.requiresSerialTracking && serialUnits.length !== moved) {
    throw new AppError("Serial-tracked quarantine batch is missing unit identities; disposition cannot continue", 409);
   }
   if (serialUnits.length && serialUnits.length !== moved) {
    throw new AppError("Quarantine batch serial records do not match the batch quantity", 409);
   }
   if (serialUnits.length) {
    await tx.inventorySerialUnit.updateMany({
     where: { id: { in: serialUnits.map(unit => unit.id) } },
     data: { locationId: destination?.id ?? null, status: destination ? "AVAILABLE" : "WRITTEN_OFF" },
    });
   }
  }
  if(destination){
   await tx.inventoryLocationBalance.upsert({where:{locationId_productVariantId:{locationId:destination.id,productVariantId:variant.id}},create:{locationId:destination.id,productVariantId:variant.id,quantity:input.quantity},update:{quantity:{increment:input.quantity}}});
  }
  const disposition=await tx.quarantineDisposition.create({data:{reference:input.reference,idempotencyKey:input.idempotencyKey,productVariantId:variant.id,warehouseId:input.warehouseId,quarantineLocationId:location.id,destinationLocationId:destination?.id??null,type:input.type,quantity:input.quantity,reason:input.reason,createdByStaffAccountId:staffAccountId}});
  await tx.inventoryLocationMovement.create({data:{productVariantId:variant.id,sourceLocationId:location.id,destinationLocationId:destination?.id??null,quantity:input.quantity,movementType:input.type==="RELEASE"?"QUARANTINE_RELEASED":"QUARANTINE_WRITTEN_OFF",referenceType:"QUARANTINE_DISPOSITION",referenceId:disposition.id,idempotencyKey:input.idempotencyKey,actorStaffAccountId:staffAccountId,reason:input.reason}});
  if(input.type==="WRITE_OFF"){
   const inv=await tx.inventory.findUniqueOrThrow({where:{productVariantId:variant.id}});
   await tx.stockMovement.create({data:{inventoryId:inv.id,type:"LOST",quantity:input.quantity,reference:input.reference,reason:input.reason,notes:"Quarantine disposition write-off"}});
  }else{
   const inv=await tx.inventory.findUniqueOrThrow({where:{productVariantId:variant.id}});
   await tx.stockMovement.create({data:{inventoryId:inv.id,type:"RECEIVED",quantity:input.quantity,reference:input.reference,reason:input.reason,notes:"Quarantine disposition released to sellable storage"}});
  }
  await createAuditLog(tx,{staffAccountId,action:input.type==="RELEASE"?"QUARANTINE_STOCK_RELEASED":"QUARANTINE_STOCK_WRITTEN_OFF",entity:"QuarantineDisposition",entityId:disposition.id,newValues:{productVariantId:variant.id,warehouseId:input.warehouseId,sourceLocationId:location.id,destinationLocationId:destination?.id??null,quantity:input.quantity,reason:input.reason}});
  return {disposition,replayed:false};
 },{timeout:30000});
}

export async function listQuarantineDestinations(staffAccountId: string){
 const warehouseIds = await getAccessibleWarehouseIds(prisma, staffAccountId);
 return prisma.warehouseLocation.findMany({where:{type:"STORAGE",isActive:true,warehouse:{isActive:true,id:{in:warehouseIds}}},orderBy:[{warehouse:{name:"asc"}},{code:"asc"}],select:{id:true,code:true,name:true,warehouseId:true}});
}
