import type { Prisma } from "@prisma/client";
import { AppError } from "../../common/errors/AppError";
import prisma from "../../infrastructure/prisma/client";
import { createAuditLog } from "../../common/utils/audit-log";

/**
 * Backward-compatible warehouse scoping: a warehouse with no active staff
 * assignments remains permission-scoped by the route. Once assignments are
 * configured, only assigned staff may operate there.
 */
async function isBusinessOwner(
  tx: Pick<Prisma.TransactionClient, "staffAccount">,
  staffAccountId: string,
): Promise<boolean> {
  const ownerRole = await tx.staffAccount.findFirst({
    where: {
      id: staffAccountId,
      status: "ACTIVE",
      roles: { some: { role: { name: "BUSINESS_OWNER" } } },
    },
    select: { id: true },
  });
  return Boolean(ownerRole);
}

export async function assertWarehouseStaffAccess(
  tx: Prisma.TransactionClient,
  warehouseId: string,
  staffAccountId: string,
): Promise<void> {
  if (await isBusinessOwner(tx, staffAccountId)) return;

  const [activeAssignmentCount, staffAssignment] = await Promise.all([
    tx.warehouseStaffAssignment.count({ where: { warehouseId, isActive: true } }),
    tx.warehouseStaffAssignment.findUnique({
      where: { warehouseId_staffAccountId: { warehouseId, staffAccountId } },
      select: { isActive: true },
    }),
  ]);
  if (activeAssignmentCount > 0 && !staffAssignment?.isActive) {
    throw new AppError("You are not assigned to this warehouse", 403);
  }
}

export async function getAccessibleWarehouseIds(
  tx: Pick<Prisma.TransactionClient, "warehouse" | "staffAccount">,
  staffAccountId: string,
  warehouseId?: string,
  includeInactive = false,
): Promise<string[]> {
  if (await isBusinessOwner(tx, staffAccountId)) {
    return tx.warehouse.findMany({
      where: {
        ...(!includeInactive ? { isActive: true } : {}),
        ...(warehouseId ? { id: warehouseId } : {}),
      },
      select: { id: true },
    }).then(rows => rows.map(warehouse => warehouse.id));
  }

  const warehouses = await tx.warehouse.findMany({
    where: {
      ...(!includeInactive ? { isActive: true } : {}),
      ...(warehouseId ? { id: warehouseId } : {}),
      OR: [
        { staffAssignments: { none: { isActive: true } } },
        { staffAssignments: { some: { staffAccountId, isActive: true } } },
      ],
    },
    select: { id: true },
  });
  if (warehouseId && warehouses.length === 0) {
    throw new AppError("You are not assigned to this warehouse", 403);
  }
  return warehouses.map(warehouse => warehouse.id);
}

export async function setWarehouseStaffAssignment(
  warehouseId: string,
  staffAccountId: string,
  assignedByStaffAccountId: string,
  isActive: boolean,
) {
  return prisma.$transaction(async (tx) => {
    const [warehouse, staff] = await Promise.all([
      tx.warehouse.findUnique({ where: { id: warehouseId }, select: { id: true } }),
      tx.staffAccount.findUnique({ where: { id: staffAccountId }, select: { id: true, status: true } }),
    ]);
    if (!warehouse) throw new AppError("Warehouse not found", 404);
    if (!staff || staff.status !== "ACTIVE") throw new AppError("Only active staff accounts can be assigned to a warehouse", 409);
    const previous = await tx.warehouseStaffAssignment.findUnique({ where: { warehouseId_staffAccountId: { warehouseId, staffAccountId } } });
    const assignment = await tx.warehouseStaffAssignment.upsert({
      where: { warehouseId_staffAccountId: { warehouseId, staffAccountId } },
      create: { warehouseId, staffAccountId, assignedByStaffAccountId, isActive },
      update: { isActive, assignedByStaffAccountId },
    });
    await createAuditLog(tx, {
      staffAccountId: assignedByStaffAccountId,
      action: isActive ? "WAREHOUSE_STAFF_ASSIGNED" : "WAREHOUSE_STAFF_UNASSIGNED",
      entity: "WarehouseStaffAssignment",
      entityId: assignment.id,
      oldValues: { warehouseId, staffAccountId, isActive: previous?.isActive ?? false },
      newValues: { warehouseId, staffAccountId, isActive: assignment.isActive },
    });
    return assignment;
  });
}
