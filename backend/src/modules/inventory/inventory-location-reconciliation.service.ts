import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import { createAuditLog } from "../../common/utils/audit-log";
import { getAccessibleWarehouseIds } from "../warehouse-receiving/warehouse-access.service";
import { allocateReservationLocations } from "./inventory-location-allocation.service";

export interface ReconcileLegacyLocationAllocationsResult {
  orderId: string;
  status: "reconciled" | "already_allocated" | "skipped" | "failed";
  reservationsAllocated: number;
  message?: string;
}

/**
 * Repairs explicitly selected, already-paid legacy orders whose confirmed
 * reservations predate warehouse-location allocation. This only creates
 * location allocation rows; it never changes inventory.quantity,
 * inventory.reservedQuantity, reservation status, or payment state.
 */
export async function reconcileLegacyLocationAllocations(
  staffAccountId: string,
  orderIds: string[],
): Promise<ReconcileLegacyLocationAllocationsResult[]> {
  if (orderIds.length === 0) throw new AppError("At least one order ID is required", 400);
  if (new Set(orderIds).size !== orderIds.length) throw new AppError("Duplicate order IDs are not allowed", 400);

  const results: ReconcileLegacyLocationAllocationsResult[] = [];
  for (const orderId of orderIds) {
    try {
      const result = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`;
        const accessibleWarehouseIds = await getAccessibleWarehouseIds(tx, staffAccountId);
        if (accessibleWarehouseIds.length === 0) {
          throw new AppError("No active warehouses are accessible to this staff account", 403);
        }

        const order = await tx.order.findUnique({
          where: { id: orderId },
          include: {
            items: { select: { productVariantId: true, quantity: true } },
            fulfillment: { select: { packages: { select: { status: true } } } },
            inventoryReservations: {
              where: { status: "CONFIRMED" },
              include: {
                inventory: { select: { productVariantId: true } },
                locationAllocations: { select: { id: true, quantity: true } },
              },
              orderBy: { inventoryId: "asc" },
            },
          },
        });
        if (!order) throw new AppError("Order not found", 404);
        if (order.status !== "CONFIRMED" || order.heldAt) {
          throw new AppError("Only confirmed, non-held orders can be reconciled", 409);
        }
        const warehouseActivePackageStatuses = new Set(["PENDING", "PACKING", "PACKED"]);
        if (order.fulfillment?.packages.length && !order.fulfillment.packages.some((pkg) => warehouseActivePackageStatuses.has(pkg.status))) {
          throw new AppError("Completed or handed-over orders cannot be reconciled into active warehouse work", 409);
        }
        if (order.inventoryReservations.length === 0) {
          throw new AppError("Order has no confirmed inventory reservations", 409);
        }

        const expected = new Map<string, number>();
        for (const item of order.items) {
          expected.set(item.productVariantId, (expected.get(item.productVariantId) ?? 0) + item.quantity);
        }
        const reserved = new Map<string, number>();
        for (const reservation of order.inventoryReservations) {
          const variantId = reservation.inventory.productVariantId;
          reserved.set(variantId, (reserved.get(variantId) ?? 0) + reservation.quantity);
          const allocated = reservation.locationAllocations.reduce((sum, row) => sum + row.quantity, 0);
          if (reservation.locationAllocations.length > 0 && allocated !== reservation.quantity) {
            throw new AppError("A reservation has a partial or inconsistent allocation; manual reconciliation is required", 409);
          }
        }
        if (
          expected.size !== reserved.size ||
          [...expected].some(([variantId, quantity]) => reserved.get(variantId) !== quantity)
        ) {
          throw new AppError("Confirmed reservations do not match the order items; manual reconciliation is required", 409);
        }

        const missing = order.inventoryReservations.filter((reservation) => reservation.locationAllocations.length === 0);
        if (missing.length === 0) {
          return {
            orderId,
            status: "already_allocated" as const,
            reservationsAllocated: 0,
          };
        }

        for (const reservation of missing) {
          await allocateReservationLocations(
            tx,
            reservation.id,
            reservation.inventory.productVariantId,
            reservation.quantity,
            order.deliveryZoneId,
            accessibleWarehouseIds,
          );
        }

        await createAuditLog(tx, {
          staffAccountId,
          action: "LEGACY_RESERVATION_LOCATION_ALLOCATIONS_RECONCILED",
          entity: "Order",
          entityId: order.id,
          oldValues: {
            orderStatus: order.status,
            missingReservationIds: missing.map((reservation) => reservation.id),
            allocationCount: 0,
          },
          newValues: {
            orderStatus: order.status,
            reconciledReservationIds: missing.map((reservation) => reservation.id),
            reservationCount: missing.length,
            warehouseIds: accessibleWarehouseIds,
            inventoryQuantitiesChanged: false,
          },
        });

        return {
          orderId,
          status: "reconciled" as const,
          reservationsAllocated: missing.length,
        };
      }, { isolationLevel: "Serializable" });
      results.push(result);
    } catch (error) {
      results.push({
        orderId,
        status: "failed",
        reservationsAllocated: 0,
        message: error instanceof Error ? error.message : "Reconciliation failed",
      });
    }
  }
  return results;
}
