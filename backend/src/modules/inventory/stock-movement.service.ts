import type { Prisma } from "@prisma/client";
import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import { applyFifoLocationDelta } from "./inventory-batch.service";
import { createAuditLog } from "../../common/utils/audit-log";
import type {
  AdjustStockInput,
  CreateStockMovementInput,
} from "./stock-movement.validation";
import { publishInventoryLowStockIfCrossed } from "./inventory-low-stock.notification";

async function deductAvailableLocationStock(
  tx: import("@prisma/client").Prisma.TransactionClient,
  productVariantId: string,
  quantity: number,
  movementType: string,
  referenceType: string,
  referenceId: string,
  reason: string,
  staffAccountId?: string,
) {
  const balances = await tx.$queryRaw<Array<{ id: string; locationId: string; quantity: number; reserved: number }>>`
    SELECT b.id,b."locationId",b.quantity,
      COALESCE((SELECT SUM(a.quantity-a."pickedQuantity")
        FROM inventory_reservation_allocations a
        JOIN inventory_reservations r ON r.id=a."reservationId"
        WHERE a."locationId"=b."locationId" AND r.status IN ('PENDING','CONFIRMED') AND a."pickedQuantity"<a.quantity),0)::int AS reserved
    FROM inventory_location_balances b
    JOIN warehouse_locations l ON l.id=b."locationId"
    JOIN warehouses w ON w.id=l."warehouseId"
    WHERE b."productVariantId"=${productVariantId}::uuid
      AND l.type='STORAGE' AND l."isActive" AND w."isActive"
      AND (
        ${staffAccountId ?? null}::uuid IS NULL
        OR NOT EXISTS (SELECT 1 FROM warehouse_staff_assignments wa WHERE wa."warehouseId"=w.id AND wa."isActive"=true)
        OR EXISTS (SELECT 1 FROM warehouse_staff_assignments wa WHERE wa."warehouseId"=w.id AND wa."staffAccountId"=${staffAccountId ?? null}::uuid AND wa."isActive"=true)
      )
    ORDER BY w.code,l.code,b.id
    FOR UPDATE OF b
  `;
  let remaining=quantity;
  for(const balance of balances){
    const available=balance.quantity-balance.reserved;
    if(available<=0) continue;
    const moved=Math.min(available,remaining);
    const changed=await tx.inventoryLocationBalance.updateMany({
      where:{id:balance.id,quantity:{gte:moved}},
      data:{quantity:{decrement:moved}},
    });
    if(changed.count!==1) throw new AppError("Warehouse location changed during stock deduction",409);
    await applyFifoLocationDelta(tx, { locationId: balance.locationId, productVariantId, delta: -moved, reference: `WRITE-OFF-${referenceId}-${balance.id}` });
    await tx.inventoryLocationMovement.create({data:{
      productVariantId,sourceLocationId:balance.locationId,quantity:moved,movementType,
      referenceType,referenceId,reason,
      ...(staffAccountId?{actorStaffAccountId:staffAccountId}:{})
    }});
    remaining-=moved;
    if(remaining===0) break;
  }
  if(remaining>0) throw new AppError("Warehouse location stock does not cover the aggregate available quantity",409);
}

export async function createStockMovement(
  input: CreateStockMovementInput,
  staffAccountId?: string,
) {
  // Receipt, return, sale and adjustment quantities must only be posted by
  // their owning business workflows. This endpoint is limited to write-offs.
  if (!Number.isSafeInteger(input.quantity) || input.quantity <= 0) {
    throw new AppError("Write-off quantity must be a positive whole number", 400);
  }

  if (input.type !== "DAMAGED" && input.type !== "LOST") {
    throw new AppError(
      "This movement type must be recorded through its dedicated inventory workflow",
      400,
    );
  }

  return prisma.$transaction(async (tx) => {
    const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id
      FROM inventory
      WHERE id = ${input.inventoryId}::uuid
      FOR UPDATE
    `;

    if (lockedRows.length === 0) {
      throw new AppError("Inventory not found", 404);
    }

    const inventory = await tx.inventory.findUnique({
      where: { id: input.inventoryId },
    });

    if (!inventory) {
      throw new AppError("Inventory not found", 404);
    }

    const availableQuantity =
      inventory.quantity - inventory.reservedQuantity - inventory.quarantineQuantity;
    if (input.quantity > availableQuantity) {
      throw new AppError(
        "Write-off exceeds available stock; reserved and quarantined units cannot be removed",
        409,
      );
    }

    const updated = await tx.inventory.updateMany({
      where: {
        id: inventory.id,
        quantity: {
          gte: inventory.reservedQuantity + inventory.quarantineQuantity + input.quantity,
        },
      },
      data: { quantity: { decrement: input.quantity } },
    });

    if (updated.count !== 1) {
      throw new AppError("Inventory changed before the write-off could be recorded", 409);
    }

    await deductAvailableLocationStock(
      tx,
      inventory.productVariantId,
      input.quantity,
      input.type,
      "STOCK_MOVEMENT",
      input.reference ?? inventory.id,
      input.reason ?? `Inventory ${input.type.toLowerCase()} write-off`,
      staffAccountId,
    );

    const updatedInventory = await tx.inventory.findUnique({
      where: { id: inventory.id },
    });

    if (!updatedInventory) {
      throw new AppError("Inventory not found after stock movement", 404);
    }

    await publishInventoryLowStockIfCrossed(tx, inventory, updatedInventory);

    const movement = await tx.stockMovement.create({
      data: {
        inventoryId: inventory.id,
        type: input.type,
        quantity: input.quantity,
        reference: input.reference ?? null,
        reason: input.reason ?? null,
        notes: input.notes ?? null,
      },
    });

    return {
      inventory: updatedInventory,
      movement,
    };
  });
}

/**
 * Applies a staff-directed stock correction and records both the movement
 * and an actor-attributed audit log in the same database transaction.
 */
export async function adjustStock(
  input: AdjustStockInput,
  staffAccountId: string,
  auditMeta?: { ipAddress?: string; userAgent?: string },
) {
  return prisma.$transaction(async (tx) => {
    // Lock the row before reading its current counters. This keeps the
    // available-stock check and resulting audit snapshot consistent.
    const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id
      FROM inventory
      WHERE id = ${input.inventoryId}::uuid
      FOR UPDATE
    `;

    if (lockedRows.length === 0) {
      throw new AppError("Inventory not found", 404);
    }

    const before = await tx.inventory.findUnique({
      where: { id: input.inventoryId },
    });

    if (!before) {
      throw new AppError("Inventory not found", 404);
    }

    const availableBefore =
      before.quantity - before.reservedQuantity - before.quarantineQuantity;

    if (input.direction === "DECREASE" && input.quantity > availableBefore) {
      throw new AppError(
        "Adjustment exceeds available stock; reserved and quarantined units cannot be removed",
        409,
      );
    }

    const updated = await tx.inventory.update({
      where: { id: before.id },
      data: {
        quantity:
          input.direction === "INCREASE"
            ? { increment: input.quantity }
            : { decrement: input.quantity },
      },
    });

    if (input.direction === "DECREASE") {
      await deductAvailableLocationStock(
        tx,before.productVariantId,input.quantity,"ADJUSTMENT_DECREASE",
        "INVENTORY_ADJUSTMENT",before.id,input.reason,staffAccountId,
      );
    } else {
      const assignedWarehouse = await tx.warehouseStaffAssignment.findFirst({
        where: { staffAccountId, isActive: true, warehouse: { isActive: true } },
        orderBy: { createdAt: "asc" },
        select: { warehouseId: true },
      });
      const storage = await tx.warehouseLocation.findFirst({
        where: {
          type: "STORAGE",
          isActive: true,
          warehouse: { isActive: true },
          ...(assignedWarehouse ? { warehouseId: assignedWarehouse.warehouseId } : { code: "LEGACY-STORAGE" }),
        },
        orderBy: { createdAt: "asc" },
      });
      if(!storage) throw new AppError("No active storage location is configured for stock increases",409);
      await tx.inventoryLocationBalance.upsert({
        where:{locationId_productVariantId:{locationId:storage.id,productVariantId:before.productVariantId}},
        create:{locationId:storage.id,productVariantId:before.productVariantId,quantity:input.quantity},
        update:{quantity:{increment:input.quantity}},
      });
      await applyFifoLocationDelta(tx, { locationId: storage.id, productVariantId: before.productVariantId, delta: input.quantity, reference: `ADJUSTMENT-${before.id}-${Date.now()}` });
      await tx.inventoryLocationMovement.create({data:{
        productVariantId:before.productVariantId,destinationLocationId:storage.id,
        quantity:input.quantity,movementType:"ADJUSTMENT_INCREASE",referenceType:"INVENTORY_ADJUSTMENT",
        referenceId:before.id,actorStaffAccountId:staffAccountId,reason:input.reason,
      }});
    }

    await publishInventoryLowStockIfCrossed(tx, before, updated);

    const movement = await tx.stockMovement.create({
      data: {
        inventoryId: before.id,
        type: "ADJUSTMENT",
        quantity: input.quantity,
        reference: input.reference ?? null,
        reason: input.reason,
        notes: [
          `Direction: ${input.direction}`,
          input.notes,
        ].filter(Boolean).join("\n"),
      },
    });

    await createAuditLog(tx, {
      staffAccountId,
      action: "INVENTORY_STOCK_ADJUSTED",
      entity: "Inventory",
      entityId: before.id,
      oldValues: {
        quantity: before.quantity,
        reservedQuantity: before.reservedQuantity,
        quarantineQuantity: before.quarantineQuantity,
        availableQuantity: availableBefore,
      },
      newValues: {
        quantity: updated.quantity,
        reservedQuantity: updated.reservedQuantity,
        quarantineQuantity: updated.quarantineQuantity,
        availableQuantity:
          updated.quantity - updated.reservedQuantity - updated.quarantineQuantity,
        direction: input.direction,
        adjustmentQuantity: input.quantity,
        reason: input.reason,
        reference: input.reference ?? null,
      },
      ...(auditMeta?.ipAddress ? { ipAddress: auditMeta.ipAddress } : {}),
      ...(auditMeta?.userAgent ? { userAgent: auditMeta.userAgent } : {}),
    });

    return {
      inventory: updated,
      movement,
    };
  });
}


export async function listInventoryMovementHistory(input: {
  page: number;
  limit: number;
  staffAccountId: string;
  productVariantId?: string;
  warehouseId?: string;
  movementType?: string;
  reference?: string;
  from?: Date;
  to?: Date;
}) {
  const assignments = await prisma.warehouseStaffAssignment.findMany({
    where: { staffAccountId: input.staffAccountId, isActive: true },
    select: { warehouseId: true },
  });
  const assignedWarehouseIds = assignments.map(item => item.warehouseId);
  if (input.warehouseId && assignedWarehouseIds.length && !assignedWarehouseIds.includes(input.warehouseId)) {
    throw new AppError("You are not assigned to this warehouse", 403);
  }
  const filters: Prisma.InventoryLocationMovementWhereInput[] = [];
  if (input.productVariantId) filters.push({ productVariantId: input.productVariantId });
  if (input.movementType) filters.push({ movementType: input.movementType });
  if (input.reference) filters.push({ OR: [
    { referenceId: { contains: input.reference, mode: "insensitive" } },
    { referenceType: { contains: input.reference, mode: "insensitive" } },
    { reason: { contains: input.reference, mode: "insensitive" } },
  ] });
  if (input.warehouseId) filters.push({ OR: [
    { sourceLocation: { is: { warehouseId: input.warehouseId } } },
    { destinationLocation: { is: { warehouseId: input.warehouseId } } },
  ] });
  else if (assignedWarehouseIds.length) filters.push({ OR: [
    { sourceLocation: { is: { warehouseId: { in: assignedWarehouseIds } } } },
    { destinationLocation: { is: { warehouseId: { in: assignedWarehouseIds } } } },
  ] });
  if (input.from || input.to) filters.push({ createdAt: {
    ...(input.from ? { gte: input.from } : {}),
    ...(input.to ? { lte: input.to } : {}),
  } });
  const where: Prisma.InventoryLocationMovementWhereInput = filters.length ? { AND: filters } : {};
  const [items, total] = await prisma.$transaction([
    prisma.inventoryLocationMovement.findMany({
      where,
      include: {
        productVariant: { select: { id: true, sku: true, name: true, product: { select: { name: true } } } },
        sourceLocation: { include: { warehouse: { select: { id: true, code: true, name: true } } } },
        destinationLocation: { include: { warehouse: { select: { id: true, code: true, name: true } } } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (input.page - 1) * input.limit,
      take: input.limit,
    }),
    prisma.inventoryLocationMovement.count({ where }),
  ]);
  return { items, pagination: { page: input.page, limit: input.limit, total, pages: Math.ceil(total / input.limit) } };
}
