import { Prisma } from "@prisma/client";
import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import { createAuditLog } from "../../common/utils/audit-log";
import { assertWarehouseStaffAccess } from "../warehouse-receiving/warehouse-access.service";
import { applyFifoLocationDelta } from "./inventory-batch.service";

export async function listStocktakes(actorId: string, warehouseId?: string) {
  const assignments = await prisma.warehouseStaffAssignment.findMany({ where: { staffAccountId: actorId, isActive: true }, select: { warehouseId: true } });
  const allowedWarehouseIds = assignments.map(item => item.warehouseId);
  return prisma.inventoryStocktake.findMany({
    where: { ...(warehouseId ? { warehouseId } : {}), ...(allowedWarehouseIds.length ? { warehouseId: { in: allowedWarehouseIds, ...(warehouseId ? { equals: warehouseId } : {}) } } : {}) },
    include: { warehouse: true, _count: { select: { lines: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}
export async function getStocktake(actorId: string, id: string) {
  const result = await prisma.inventoryStocktake.findUnique({
    where: { id },
    include: { warehouse: true, lines: { include: { location: true, productVariant: { include: { product: true } } }, orderBy: [{ locationId: "asc" }, { productVariantId: "asc" }] } },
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
    const variants = await tx.productVariant.findMany({
      where: { isActive: true, inventory: { isNot: null } },
      select: { id: true },
      orderBy: { sku: "asc" },
    });
    const balances = await tx.inventoryLocationBalance.findMany({
      where: { locationId: { in: locations.map(location => location.id) }, productVariantId: { in: variants.map(variant => variant.id) } },
      select: { locationId: true, productVariantId: true, quantity: true },
    });
    const balanceByKey = new Map(balances.map(balance => [`${balance.locationId}:${balance.productVariantId}`, balance.quantity]));
    const snapshotLines = locations.flatMap(location => variants.map(variant => ({
      locationId: location.id,
      productVariantId: variant.id,
      expectedQuantity: balanceByKey.get(`${location.id}:${variant.id}`) ?? 0,
    })));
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
    return created;
  });
}
export async function recordStocktakeCount(actorId: string, stocktakeId: string, lineId: string, countedQuantity: number, notes?: string) {
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM inventory_stocktakes WHERE id = ${stocktakeId}::uuid FOR UPDATE`;
    const line = await tx.inventoryStocktakeLine.findUnique({ where: { id: lineId }, include: { stocktake: true, location: true } });
    if (!line || line.stocktakeId !== stocktakeId) throw new AppError("Stocktake line not found", 404);
    await assertWarehouseStaffAccess(tx, line.stocktake.warehouseId, actorId);
    if (line.stocktake.status !== "COUNTING") throw new AppError("Counts can only be recorded while stocktake is counting", 409);
    const updated = await tx.inventoryStocktakeLine.update({ where: { id: lineId }, data: { countedQuantity, variance: countedQuantity - line.expectedQuantity, countedByStaffId: actorId, countedAt: new Date(), ...(notes !== undefined ? { notes: notes.trim() } : {}) } });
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
      if (line.countedQuantity === null) throw new AppError("Stocktake contains uncounted lines", 409);
      const balance = await tx.inventoryLocationBalance.findUnique({ where: { locationId_productVariantId: { locationId: line.locationId, productVariantId: line.productVariantId } } });
      const current = balance?.quantity ?? 0;
      const delta = line.countedQuantity - current;
      if (delta === 0) continue;
      const reserved = await tx.inventoryReservationAllocation.aggregate({
        where: { locationId: line.locationId, reservation: { status: { in: ["PENDING", "CONFIRMED"] } } },
        _sum: { quantity: true, pickedQuantity: true },
      });
      const allocated = Math.max(0, (reserved._sum.quantity ?? 0) - (reserved._sum.pickedQuantity ?? 0));
      if (line.countedQuantity < allocated) throw new AppError("Counted stock is below active reserved quantity; resolve reservations before approving", 409);
      const inventory = await tx.inventory.findUnique({ where: { productVariantId: line.productVariantId } });
      if (!inventory) throw new AppError("Inventory record not found for a stocktake item", 409);
      if (delta < 0 && inventory.quantity + delta < 0) throw new AppError("Stocktake variance would make aggregate sellable inventory negative", 409);
      await applyFifoLocationDelta(tx, { locationId: line.locationId, productVariantId: line.productVariantId, delta, reference: `STOCKTAKE-${stocktake.reference}-${line.id}` });
      if (balance) await tx.inventoryLocationBalance.update({ where: { id: balance.id }, data: { quantity: line.countedQuantity } });
      else if (line.countedQuantity > 0) await tx.inventoryLocationBalance.create({ data: { locationId: line.locationId, productVariantId: line.productVariantId, quantity: line.countedQuantity } });
      await tx.inventory.update({ where: { id: inventory.id }, data: { quantity: { increment: delta } } });
      await tx.stockMovement.create({ data: { inventoryId: inventory.id, type: "ADJUSTMENT", quantity: Math.abs(delta), reference: stocktake.reference, reason: "Approved physical stocktake variance", notes: `Stocktake ${stocktake.reference}: ${delta > 0 ? "increase" : "decrease"} of ${Math.abs(delta)} units.` } });
      await tx.inventoryLocationMovement.create({ data: { productVariantId: line.productVariantId, ...(delta < 0 ? { sourceLocationId: line.locationId } : { destinationLocationId: line.locationId }), quantity: Math.abs(delta), movementType: "STOCKTAKE_ADJUSTMENT", referenceType: "STOCKTAKE", referenceId: stocktake.id, actorStaffAccountId: actorId, reason: "Approved physical count variance" } });
    }
    const updated = await tx.inventoryStocktake.update({ where: { id }, data: { status: "COMPLETED", approvedAt: new Date(), approvedByStaffAccountId: actorId, completedAt: new Date() } });
    await createAuditLog(tx, { staffAccountId: actorId, action: "INVENTORY_STOCKTAKE_APPROVED", entity: "InventoryStocktake", entityId: id, newValues: { status: updated.status, approvedByStaffAccountId: actorId, lineCount: stocktake.lines.length } });
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
