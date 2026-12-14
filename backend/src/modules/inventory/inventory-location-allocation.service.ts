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
  allowedWarehouseIds?: string[],
): Promise<void> {
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    throw new AppError("Location allocation quantity must be a positive integer", 400);
  }

  const trackingPolicy = await tx.productVariant.findUnique({
    where: { id: productVariantId },
    select: { product: { select: { category: { select: { requiresExpiryTracking: true, requiresSerialTracking: true } } } } },
  });
  if (!trackingPolicy) throw new AppError("Product variant not found for location allocation", 404);
  const expiryTracked = trackingPolicy.product.category.requiresExpiryTracking;
  const serialRequired = trackingPolicy.product.category.requiresSerialTracking;
  const existingSerialCount = await tx.inventorySerialUnit.count({
    where: { productVariantId, status: { in: ["AVAILABLE", "RESERVED", "IN_TRANSIT", "PICKED"] } },
  });
  const serialTracked = serialRequired || existingSerialCount > 0;

  const balances = await tx.$queryRaw<Array<{
    locationId: string;
    quantity: number;
    eligibleQuantity: number;
    reservedAtLocation: number;
  }>>`
    SELECT b."locationId", b.quantity,
      COALESCE((
        SELECT SUM(ib.quantity)
        FROM inventory_batch_location_balances ib
        JOIN inventory_batches batch ON batch.id=ib."batchId"
        WHERE ib."locationId"=b."locationId"
          AND batch."productVariantId"=b."productVariantId"
          AND batch."expiryDate">NOW()
      ),0)::int AS "eligibleQuantity",
      COALESCE((
        SELECT SUM(a.quantity-a."pickedQuantity")
        FROM inventory_reservation_allocations a
        JOIN inventory_reservations r ON r.id=a."reservationId"
        JOIN inventory i ON i.id=r."inventoryId"
        WHERE a."locationId"=b."locationId"
          AND i."productVariantId"=b."productVariantId"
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
      AND (${allowedWarehouseIds ? Prisma.sql`w.id IN (${Prisma.join(allowedWarehouseIds)})` : Prisma.sql`TRUE`})
      AND (${deliveryZoneId ?? null}::uuid IS NULL
        OR NOT EXISTS (SELECT 1 FROM warehouse_delivery_zones wz WHERE wz."zoneId"=${deliveryZoneId ?? null}::uuid AND wz."isActive"=true)
        OR wd.id IS NOT NULL)
    ORDER BY COALESCE(wd.priority,100),w.code,l.code,b.id
    FOR UPDATE OF b
  `;

  let remaining = quantity;
  const allocations: Array<{ locationId: string; quantity: number }> = [];
  for (const balance of balances) {
    const physicalQuantity = expiryTracked ? balance.eligibleQuantity : balance.quantity;
    const available = physicalQuantity - balance.reservedAtLocation;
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
  await tx.inventorySerialUnit.updateMany({
    where: { reservationId, status: "RESERVED" },
    data: { reservationId: null, status: "AVAILABLE" },
  });
  await tx.inventoryReservationAllocation.createMany({
    data: allocations.map((allocation) => ({
      reservationId,
      locationId: allocation.locationId,
      quantity: allocation.quantity,
    })),
  });
  if (serialTracked) {
    for (const allocation of allocations) {
      const serialUnits = await tx.inventorySerialUnit.findMany({
        where: {
          productVariantId,
          locationId: allocation.locationId,
          status: "AVAILABLE",
          ...(expiryTracked ? { batch: { is: { expiryDate: { gt: new Date() } } } } : {}),
        },
        orderBy: expiryTracked
          ? [{ batch: { expiryDate: "asc" } }, { receivedAt: "asc" }, { serialNumber: "asc" }]
          : [{ receivedAt: "asc" }, { serialNumber: "asc" }],
        take: allocation.quantity,
        select: { id: true },
      });
      if (serialUnits.length !== allocation.quantity) {
        throw new AppError("Serial-tracked inventory does not have enough unreserved serial units at an allocated warehouse location", 409);
      }
      await tx.inventorySerialUnit.updateMany({
        where: { id: { in: serialUnits.map(unit => unit.id) } },
        data: { status: "RESERVED", reservationId },
      });
    }
  }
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
