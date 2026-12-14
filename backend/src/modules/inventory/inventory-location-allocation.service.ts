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
        SELECT SUM(a.quantity)
        FROM inventory_reservation_allocations a
        JOIN inventory_reservations r ON r.id=a."reservationId"
        WHERE a."locationId"=b."locationId"
          AND r.status='PENDING'
          AND r.id <> ${reservationId}::uuid
      ),0)::int AS "reservedAtLocation"
    FROM inventory_location_balances b
    JOIN warehouse_locations l ON l.id=b."locationId"
    JOIN warehouses w ON w.id=l."warehouseId"
    WHERE b."productVariantId"=${productVariantId}::uuid
      AND l.type='STORAGE' AND l."isActive"=true AND w."isActive"=true
    ORDER BY w.code,l.code,b.id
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
export async function consumeReservationLocations(
  tx: Prisma.TransactionClient,
  reservationId: string,
  productVariantId: string,
  referenceId: string,
): Promise<void> {
  const allocations = await tx.inventoryReservationAllocation.findMany({
    where: { reservationId },
    include: {
      location: { select: { id: true, type: true } },
    },
    orderBy: { locationId: "asc" },
  });
  if (allocations.length === 0) {
    throw new AppError("The reservation has no warehouse location allocations", 409);
  }

  for (const allocation of allocations) {
    if (allocation.location.type !== "STORAGE") {
      throw new AppError("A reservation points to a non-storage location", 409);
    }
    const deducted = await tx.inventoryLocationBalance.updateMany({
      where: {
        locationId: allocation.locationId,
        productVariantId,
        quantity: { gte: allocation.quantity },
      },
      data: { quantity: { decrement: allocation.quantity } },
    });
    if (deducted.count !== 1) {
      throw new AppError("Reserved warehouse location stock is inconsistent", 409);
    }
    await tx.inventoryLocationMovement.create({
      data: {
        productVariantId,
        sourceLocationId: allocation.locationId,
        quantity: allocation.quantity,
        movementType: "SALE",
        referenceType: "ORDER",
        referenceId,
        reason: "Stock deducted from its reserved warehouse location after successful payment",
      },
    });
  }
  const total = allocations.reduce((sum, allocation) => sum + allocation.quantity, 0);
  const reservation = await tx.inventoryReservation.findUnique({
    where: { id: reservationId },
    select: { quantity: true },
  });
  if (!reservation || total !== reservation.quantity) {
    throw new AppError("Warehouse allocations do not equal the reservation quantity", 409);
  }
}
