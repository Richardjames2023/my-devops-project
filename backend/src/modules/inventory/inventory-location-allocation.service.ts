import type { Prisma } from "@prisma/client";
import { AppError } from "../../common/errors/AppError";

/**
 * Allocate a reservation against active STORAGE balances. Location balances
 * remain physical on-hand quantities; pending reservation allocations reduce
 * location-level availability without prematurely deducting stock.
 */
export async function allocateReservationLocations(
  tx: Prisma.TransactionClient,
  reservationId: string,
  productVariantId: string,
  quantity: number,
  deliveryZoneId?: string | null,
): Promise<void> {
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    throw new AppError("Location allocation quantity must be a positive integer", 400);
  }

  const balances = await tx.$queryRaw<Array<{
    locationId: string;
    quantity: number;
    reservedAtLocation: number;
  }>>`
    SELECT b."locationId", b.quantity,
      COALESCE((
        SELECT SUM(a.quantity-a."pickedQuantity")
        FROM inventory_reservation_allocations a
        JOIN inventory_reservations r ON r.id=a."reservationId"
        WHERE a."locationId"=b."locationId"
          AND r.status IN ('PENDING','CONFIRMED')
          AND a."pickedQuantity" < a.quantity
          AND r.id <> ${reservationId}::uuid
      ),0)::int AS "reservedAtLocation"
    FROM inventory_location_balances b
    JOIN warehouse_locations l ON l.id=b."locationId"
    JOIN warehouses w ON w.id=l."warehouseId"
    LEFT JOIN warehouse_delivery_zones wd
      ON wd."warehouseId"=w.id AND wd."zoneId"=${deliveryZoneId ?? null}::uuid AND wd."isActive"=true
    WHERE b."productVariantId"=${productVariantId}::uuid
      AND l.type='STORAGE' AND l."isActive"=true AND w."isActive"=true
      AND (${deliveryZoneId ?? null}::uuid IS NULL
        OR NOT EXISTS (SELECT 1 FROM warehouse_delivery_zones wz WHERE wz."zoneId"=${deliveryZoneId ?? null}::uuid AND wz."isActive"=true)
        OR wd.id IS NOT NULL)
    ORDER BY COALESCE(wd.priority,100),w.code,l.code,b.id
    FOR UPDATE OF b
  `;

  let remaining = quantity;
  const allocations: Array<{ locationId: string; quantity: number }> = [];
  for (const balance of balances) {
    const available = balance.quantity - balance.reservedAtLocation;
    if (available <= 0) continue;
    const allocated = Math.min(available, remaining);
    allocations.push({ locationId: balance.locationId, quantity: allocated });
    remaining -= allocated;
    if (remaining === 0) break;
  }

  if (remaining > 0) {
    throw new AppError(
      "Warehouse location stock is insufficient for this reservation. Reconcile location balances before accepting payment.",
      409,
    );
  }

  await tx.inventoryReservationAllocation.deleteMany({ where: { reservationId } });
  await tx.inventoryReservationAllocation.createMany({
    data: allocations.map((allocation) => ({
      reservationId,
      locationId: allocation.locationId,
      quantity: allocation.quantity,
    })),
  });
}

/** Deduct the exact reserved locations after payment succeeds. */
export async function assertReservationLocations(
  tx: Prisma.TransactionClient,
  reservationId: string,
  productVariantId: string,
): Promise<void> {
  const allocations = await tx.inventoryReservationAllocation.findMany({
    where: { reservationId },
    include: { location: { select: { id: true, type: true } } },
  });
  const reservation = await tx.inventoryReservation.findUnique({
    where: { id: reservationId },
    select: { quantity: true },
  });
  const total = allocations.reduce((sum, allocation) => sum + allocation.quantity, 0);
  if (!reservation || total !== reservation.quantity || allocations.some((item) => item.location.type !== "STORAGE")) {
    throw new AppError("Warehouse allocations do not equal the reservation quantity or point to a non-storage location", 409);
  }
  const variant = await tx.inventory.findUnique({
    where: { productVariantId },
    select: { id: true },
  });
  if (!variant) throw new AppError("Inventory record is missing for this reservation", 409);
}
