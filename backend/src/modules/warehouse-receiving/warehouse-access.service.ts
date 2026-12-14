import type { Prisma } from "@prisma/client";
import { AppError } from "../../common/errors/AppError";

/**
 * Backward-compatible warehouse scoping: a warehouse with no active staff
 * assignments remains permission-scoped by the route. Once assignments are
 * configured, only assigned staff may operate there.
 */
export async function assertWarehouseStaffAccess(
  tx: Prisma.TransactionClient,
  warehouseId: string,
  staffAccountId: string,
): Promise<void> {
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
