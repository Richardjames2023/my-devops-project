import { Prisma } from "@prisma/client";
import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import { createAuditLog } from "../../common/utils/audit-log";
import type { CreatePurchaseOrderInput, ReceiveGoodsInput } from "./receiving.validation";

export async function createPurchaseOrder(input: CreatePurchaseOrderInput, staffAccountId: string) {
  return prisma.$transaction(async (tx) => {
    const variants = await tx.productVariant.findMany({
      where: { id: { in: input.lines.map((line) => line.productVariantId) } },
      select: { id: true },
    });
    if (variants.length !== input.lines.length) throw new AppError("One or more product variants were not found", 404);

    return tx.purchaseOrder.create({
      data: {
        reference: input.reference,
        supplierName: input.supplierName,
        ...(input.supplierReference !== undefined ? { supplierReference: input.supplierReference } : {}),
        currency: input.currency.toUpperCase(),
        overReceiptTolerancePct: input.overReceiptTolerancePct,
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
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
    if (order.status !== "DRAFT") {
      throw new AppError("Only draft purchase orders can be issued", 409);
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
      oldValues: { status: "DRAFT" },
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

export async function listPurchaseOrders(status?: "DRAFT" | "OPEN" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED") {
  return prisma.purchaseOrder.findMany({
    where: status ? { status } : {},
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { lines: { include: { productVariant: { include: { product: { select: { name: true } }, barcodes: true } } } } },
  });
}

export async function registerVariantBarcode(
  productVariantId: string,
  input: { barcode: string; symbology: string; packagingLevel: string; isPrimary: boolean },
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
    return tx.productVariantBarcode.create({
      data: { productVariantId, ...input },
    });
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

    const lineIds = input.lines.map((line) => line.purchaseOrderLineId);
    const orderLines = order.lines.filter((line) => lineIds.includes(line.id));
    if (orderLines.length !== input.lines.length) throw new AppError("Receipt contains a line that does not belong to this purchase order", 400);

    for (const receivedLine of input.lines) {
      const poLine = orderLines.find((line) => line.id === receivedLine.purchaseOrderLineId)!;
      const previous = await tx.goodsReceiptLine.aggregate({
        where: { purchaseOrderLineId: poLine.id },
        _sum: { deliveredQuantity: true },
      });
      const cumulative = (previous._sum.deliveredQuantity ?? 0) + receivedLine.deliveredQuantity;
      const maxAllowed = Math.floor(poLine.orderedQuantity * (1 + Number(order.overReceiptTolerancePct) / 100));
      if (cumulative > maxAllowed) {
        throw new AppError(
          `Receiving this quantity exceeds the permitted amount for purchase order line ${poLine.id}. A manager must approve an amended quantity or tolerance.`,
          409,
          true,
          "OVER_RECEIPT_NOT_ALLOWED",
        );
      }
    }

    const receipt = await tx.goodsReceipt.create({
      data: {
        receiptNumber: input.receiptNumber,
        purchaseOrderId,
        receivedByStaffAccountId: staffAccountId,
        idempotencyKey: input.idempotencyKey,
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        lines: {
          create: input.lines.map((line) => {
            const poLine = orderLines.find((item) => item.id === line.purchaseOrderLineId)!;
            return {
              purchaseOrderLine: { connect: { id: poLine.id } },
              deliveredQuantity: line.deliveredQuantity,
              acceptedQuantity: line.acceptedQuantity,
              damagedQuantity: line.damagedQuantity,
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
      const inventory = await tx.inventory.upsert({
        where: { productVariantId: poLine.productVariantId },
        create: {
          productVariantId: poLine.productVariantId,
          quantity: receivedLine.deliveredQuantity,
          quarantineQuantity: receivedLine.damagedQuantity,
        },
        update: {
          quantity: { increment: receivedLine.deliveredQuantity },
          quarantineQuantity: { increment: receivedLine.damagedQuantity },
        },
      });

      await tx.stockMovement.create({
        data: {
          inventoryId: inventory.id,
          type: "RECEIVED",
          quantity: receivedLine.deliveredQuantity,
          reference: receipt.receiptNumber,
          reason: receivedLine.damagedQuantity > 0 ? "Purchase order receipt; damaged units held in quarantine" : "Purchase order receipt",
          notes: receivedLine.damagedQuantity > 0
            ? `Accepted: ${receivedLine.acceptedQuantity}; quarantined damaged: ${receivedLine.damagedQuantity}; ${receivedLine.damageReason}`
            : `Accepted: ${receivedLine.acceptedQuantity}; damaged: 0`,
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
