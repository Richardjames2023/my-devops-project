import { Prisma } from "@prisma/client";
import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import { createAuditLog } from "../../common/utils/audit-log";
import { assertWarehouseStaffAccess, getAccessibleWarehouseIds } from "../warehouse-receiving/warehouse-access.service";
import { applyFifoLocationDelta } from "./inventory-batch.service";

export async function listStocktakes(actorId: string, warehouseId?: string) {
  const allowedWarehouseIds = await getAccessibleWarehouseIds(prisma, actorId, warehouseId);
  return prisma.inventoryStocktake.findMany({
    where: { warehouseId: { in: allowedWarehouseIds } },
    include: { warehouse: true, _count: { select: { lines: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}
export async function getStocktake(actorId: string, id: string) {
  const result = await prisma.inventoryStocktake.findUnique({
    where: { id },
    include: { warehouse: true, lines: { include: { location: true, batch: true, productVariant: { include: { product: { include: { category: true } } } } }, orderBy: [{ locationId: "asc" }, { productVariantId: "asc" }] } },
  });
  if (!result) throw new AppError("Stocktake not found", 404);
  await prisma.$transaction(tx => assertWarehouseStaffAccess(tx, result.warehouseId, actorId));
  if (result.status === "COUNTING") {
    return { ...result, lines: result.lines.map(line => ({ ...line, expectedQuantity: null, variance: null })) };
  }
  return result;
}
export async function createStocktake(actorId: string, input: { warehouseId: string; reference: string; notes?: string | undefined }) {
  return prisma.$transaction(async tx => {
    await assertWarehouseStaffAccess(tx, input.warehouseId, actorId);
    const warehouse = await tx.warehouse.findFirst({ where: { id: input.warehouseId, isActive: true }, select: { id: true } });
    if (!warehouse) throw new AppError("Active warehouse not found", 404);
    const locations = await tx.warehouseLocation.findMany({
      where: { warehouseId: input.warehouseId, type: "STORAGE", isActive: true },
      select: { id: true },
      orderBy: [{ code: "asc" }, { id: "asc" }],
    });
    const locationIds = locations.map(location => location.id);
    const variants = await tx.productVariant.findMany({
      where: {
        isActive: true,
        inventory: { isNot: null },
        OR: [
          { locationBalances: { some: { locationId: { in: locationIds } } } },
          {
            inventoryBatches: {
              some: {
                balances: {
                  some: { locationId: { in: locationIds }, quantity: { gt: 0 } },
                },
              },
            },
          },
        ],
      },
      select: { id: true, product: { select: { category: { select: { requiresBatchTracking: true, requiresExpiryTracking: true, requiresSerialTracking: true } } } } },
      orderBy: { sku: "asc" },
    });
    const balances = await tx.inventoryLocationBalance.findMany({
      where: { locationId: { in: locationIds }, productVariantId: { in: variants.map(variant => variant.id) } },
      select: { locationId: true, productVariantId: true, quantity: true },
    });
    const batchBalances = await tx.inventoryBatchLocationBalance.findMany({
      where: { locationId: { in: locationIds }, quantity: { gt: 0 }, batch: { productVariantId: { in: variants.map(variant => variant.id) } } },
      select: { locationId: true, batchId: true, quantity: true, batch: { select: { productVariantId: true } } },
    });
    const balanceByKey = new Map(balances.map(balance => [`${balance.locationId}:${balance.productVariantId}`, balance.quantity]));
    const batchesByKey = new Map<string, typeof batchBalances>();
    for (const balance of batchBalances) {
      const key = `${balance.locationId}:${balance.batch.productVariantId}`;
      batchesByKey.set(key, [...(batchesByKey.get(key) ?? []), balance]);
    }
    const snapshotLines = locations.flatMap(location => variants.flatMap(variant => {
      const key = `${location.id}:${variant.id}`;
      const policy = variant.product.category;
      if (policy.requiresBatchTracking || policy.requiresExpiryTracking || policy.requiresSerialTracking) {
        const batches = batchesByKey.get(key) ?? [];
        return batches.length ? batches.map(batch => ({ locationId: location.id, productVariantId: variant.id, batchId: batch.batchId, expectedQuantity: batch.quantity })) : [{ locationId: location.id, productVariantId: variant.id, expectedQuantity: 0 }];
      }
      return [{ locationId: location.id, productVariantId: variant.id, expectedQuantity: balanceByKey.get(key) ?? 0 }];
    }));
    const created = await tx.inventoryStocktake.create({
      data: {
        reference: input.reference.trim(), warehouseId: input.warehouseId,
        createdByStaffAccountId: actorId, status: "COUNTING",
        ...(input.notes !== undefined ? { notes: input.notes.trim() } : {}),

      },
      include: { lines: true },
    });
    if (snapshotLines.length) {
      await tx.inventoryStocktakeLine.createMany({
        data: snapshotLines.map(line => ({ stocktakeId: created.id, ...line })),
      });
    }
    await createAuditLog(tx, { staffAccountId: actorId, action: "INVENTORY_STOCKTAKE_CREATED", entity: "InventoryStocktake", entityId: created.id, newValues: { reference: created.reference, warehouseId: created.warehouseId, lineCount: snapshotLines.length } });
    return await tx.inventoryStocktake.findUnique({ where: { id: created.id }, include: { lines: true, warehouse: true } }) ?? created;
  });
}
export async function recordStocktakeCount(actorId: string, stocktakeId: string, lineId: string, countedQuantity: number, notes?: string, countedSerialNumbers: string[] = []) {
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM inventory_stocktakes WHERE id = ${stocktakeId}::uuid FOR UPDATE`;
    const line = await tx.inventoryStocktakeLine.findUnique({ where: { id: lineId }, include: { stocktake: true, location: true } });
    if (!line || line.stocktakeId !== stocktakeId) throw new AppError("Stocktake line not found", 404);
    await assertWarehouseStaffAccess(tx, line.stocktake.warehouseId, actorId);
    if (line.stocktake.status !== "COUNTING") throw new AppError("Counts can only be recorded while stocktake is counting", 409);
    const policy = await tx.productVariant.findUnique({ where: { id: line.productVariantId }, select: { product: { select: { category: { select: { requiresSerialTracking: true } } } } } });
    const serials = countedSerialNumbers.map(value => value.trim().toUpperCase()).filter(Boolean);
    if (new Set(serials).size !== serials.length) throw new AppError("Counted serial numbers must be unique", 400);
    if (policy?.product.category.requiresSerialTracking && serials.length !== countedQuantity) throw new AppError("Enter every physical serial number for this counted quantity", 400);
    if (!policy?.product.category.requiresSerialTracking && serials.length) throw new AppError("Serial numbers are only accepted for serial-tracked categories", 400);
    const updated = await tx.inventoryStocktakeLine.update({ where: { id: lineId }, data: { countedQuantity, countedSerialNumbers: serials, variance: countedQuantity - line.expectedQuantity, countedByStaffId: actorId, countedAt: new Date(), ...(notes !== undefined ? { notes: notes.trim() } : {}) } });
    await createAuditLog(tx, { staffAccountId: actorId, action: "INVENTORY_STOCKTAKE_LINE_COUNTED", entity: "InventoryStocktakeLine", entityId: lineId, oldValues: { countedQuantity: line.countedQuantity, variance: line.variance }, newValues: { countedQuantity, variance: updated.variance, stocktakeId } });
    return updated;
  });
}
export async function submitStocktake(actorId: string, id: string) {
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM inventory_stocktakes WHERE id = ${id}::uuid FOR UPDATE`;
    const stocktake = await tx.inventoryStocktake.findUnique({ where: { id }, include: { lines: true } });
    if (!stocktake) throw new AppError("Stocktake not found", 404);
    await assertWarehouseStaffAccess(tx, stocktake.warehouseId, actorId);
    if (stocktake.status !== "COUNTING" || stocktake.lines.length === 0 || stocktake.lines.some(l => l.countedQuantity === null)) throw new AppError("Every stocktake line must be counted before submission", 409);
    const updated = await tx.inventoryStocktake.update({ where: { id }, data: { status: "SUBMITTED", submittedAt: new Date() } });
    await createAuditLog(tx, { staffAccountId: actorId, action: "INVENTORY_STOCKTAKE_SUBMITTED", entity: "InventoryStocktake", entityId: id, newValues: { status: updated.status } });
    return updated;
  });
}
export async function approveStocktake(actorId: string, id: string) {
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM inventory_stocktakes WHERE id = ${id}::uuid FOR UPDATE`;
    const stocktake = await tx.inventoryStocktake.findUnique({ where: { id }, include: { lines: true } });
    if (!stocktake) throw new AppError("Stocktake not found", 404);
    await assertWarehouseStaffAccess(tx, stocktake.warehouseId, actorId);
    if (stocktake.status !== "SUBMITTED") throw new AppError("Only submitted stocktakes can be approved", 409);
    if (stocktake.createdByStaffAccountId === actorId || stocktake.lines.some(line => line.countedByStaffId === actorId)) {
      throw new AppError("Stocktakes must be approved by a different staff member who did not perform the count", 403);
    }
    for (const line of stocktake.lines) {
      if (line.countedQuantity === null || !line.countedAt) throw new AppError("Stocktake contains uncounted lines", 409);
      const movementAfterCount = await tx.inventoryLocationMovement.count({
        where: {
          productVariantId: line.productVariantId,
          createdAt: { gt: line.countedAt },
          OR: [{ sourceLocationId: line.locationId }, { destinationLocationId: line.locationId }],
        },
      });
      if (movementAfterCount > 0) throw new AppError("Stock moved after this line was counted. Recount the affected line before approval.", 409);
      const policy = await tx.productVariant.findUnique({
        where: { id: line.productVariantId },
        select: { product: { select: { category: { select: { requiresBatchTracking: true, requiresExpiryTracking: true, requiresSerialTracking: true } } } } },
      });
      const tracked = Boolean(policy?.product.category.requiresBatchTracking || policy?.product.category.requiresExpiryTracking || policy?.product.category.requiresSerialTracking);
      const locationBalance = await tx.inventoryLocationBalance.findUnique({ where: { locationId_productVariantId: { locationId: line.locationId, productVariantId: line.productVariantId } } });
      const inventory = await tx.inventory.findUnique({ where: { productVariantId: line.productVariantId } });
      if (!inventory) throw new AppError("Inventory record not found for a stocktake item", 409);
      let current = locationBalance?.quantity ?? 0;
      let delta = line.countedQuantity - current;
      const countedAtLocation = stocktake.lines
        .filter(candidate => candidate.locationId === line.locationId && candidate.productVariantId === line.productVariantId)
        .reduce((sum, candidate) => sum + (candidate.countedQuantity ?? 0), 0);
      const reserved = await tx.inventoryReservationAllocation.aggregate({
        where: { locationId: line.locationId, reservation: { inventory: { productVariantId: line.productVariantId }, status: { in: ["PENDING", "CONFIRMED"] } } },
        _sum: { quantity: true, pickedQuantity: true },
      });
      const allocated = Math.max(0, (reserved._sum.quantity ?? 0) - (reserved._sum.pickedQuantity ?? 0));
      if (countedAtLocation < allocated) throw new AppError("Counted stock is below active reserved quantity; resolve reservations before approving", 409);
      if (delta < 0 && inventory.quantity + delta < 0) throw new AppError("Stocktake variance would make aggregate sellable inventory negative", 409);
      if (tracked) {
        if (!line.batchId && line.countedQuantity > 0) throw new AppError("Tracked stock with no recorded batch cannot be increased through stocktake; reconcile it through goods receiving", 409);
        const batchBalance = line.batchId ? await tx.inventoryBatchLocationBalance.findUnique({ where: { batchId_locationId: { batchId: line.batchId, locationId: line.locationId } } }) : null;
        current = batchBalance?.quantity ?? 0;
        delta = line.countedQuantity - current;
        if (policy?.product.category.requiresSerialTracking) {
          const existing = await tx.inventorySerialUnit.findMany({
            where: { productVariantId: line.productVariantId, locationId: line.locationId, ...(line.batchId ? { batchId: line.batchId } : {}), status: { in: ["AVAILABLE", "RESERVED"] } },
            select: { id: true, serialNumber: true, status: true, reservationId: true },
          });
          const existingNumbers = new Set(existing.map(unit => unit.serialNumber.toUpperCase()));
          const observed = new Set(line.countedSerialNumbers.map(value => value.toUpperCase()));
          if (observed.size !== line.countedQuantity || [...observed].some(value => !existingNumbers.has(value))) {
            throw new AppError("Counted serials must match registered units in this batch and location. Unknown units must be received through goods receiving.", 409);
          }
          const missing = existing.filter(unit => !observed.has(unit.serialNumber.toUpperCase()));
          if (missing.some(unit => unit.status === "RESERVED" || unit.reservationId)) throw new AppError("A missing serial unit is reserved; release its reservation before approving this count", 409);
          if (missing.length) await tx.inventorySerialUnit.updateMany({ where: { id: { in: missing.map(unit => unit.id) } }, data: { locationId: null, status: "WRITTEN_OFF" } });
        }
        if (delta !== 0) {
          if (!line.batchId) throw new AppError("Tracked stock variance requires a recorded batch", 409);
          await tx.inventoryBatchLocationBalance.upsert({
            where: { batchId_locationId: { batchId: line.batchId, locationId: line.locationId } },
            create: { batchId: line.batchId, locationId: line.locationId, quantity: line.countedQuantity },
            update: { quantity: line.countedQuantity },
          });
          await tx.inventoryLocationBalance.upsert({
            where: { locationId_productVariantId: { locationId: line.locationId, productVariantId: line.productVariantId } },
            create: { locationId: line.locationId, productVariantId: line.productVariantId, quantity: line.countedQuantity },
            update: { quantity: { increment: delta } },
          });
          await tx.inventory.update({ where: { id: inventory.id }, data: { quantity: { increment: delta } } });
        }
      } else {
        if (delta !== 0) {
          await applyFifoLocationDelta(tx, { locationId: line.locationId, productVariantId: line.productVariantId, delta, reference: "STOCKTAKE-" + stocktake.reference + "-" + line.id });
          if (locationBalance) await tx.inventoryLocationBalance.update({ where: { id: locationBalance.id }, data: { quantity: line.countedQuantity } });
          else if (line.countedQuantity > 0) await tx.inventoryLocationBalance.create({ data: { locationId: line.locationId, productVariantId: line.productVariantId, quantity: line.countedQuantity } });
          await tx.inventory.update({ where: { id: inventory.id }, data: { quantity: { increment: delta } } });
        }
      }
      if (delta !== 0) {
        await tx.stockMovement.create({ data: { inventoryId: inventory.id, type: "ADJUSTMENT", quantity: Math.abs(delta), reference: stocktake.reference, reason: "Approved physical stocktake variance", notes: "Stocktake " + stocktake.reference + ": " + (delta > 0 ? "increase" : "decrease") + " of " + Math.abs(delta) + " units." } });
        await tx.inventoryLocationMovement.create({ data: { productVariantId: line.productVariantId, ...(delta < 0 ? { sourceLocationId: line.locationId } : { destinationLocationId: line.locationId }), quantity: Math.abs(delta), movementType: "STOCKTAKE_ADJUSTMENT", referenceType: "STOCKTAKE", referenceId: stocktake.id, actorStaffAccountId: actorId, reason: "Approved physical count variance" } });
      }
    }
    const updated = await tx.inventoryStocktake.update({ where: { id }, data: { status: "COMPLETED", approvedAt: new Date(), approvedByStaffAccountId: actorId, completedAt: new Date() } });
    await createAuditLog(tx, { staffAccountId: actorId, action: "INVENTORY_STOCKTAKE_APPROVED", entity: "InventoryStocktake", entityId: id, newValues: { status: updated.status, approvedByStaffAccountId: actorId, lineCount: stocktake.lines.length } });
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
