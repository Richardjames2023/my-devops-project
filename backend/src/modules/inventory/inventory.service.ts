import { Prisma } from "@prisma/client";
import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import { applyFifoLocationDelta } from "./inventory-batch.service";
import type { CreateInventoryInput } from "./inventory.validation";
import { publishInventoryLowStockIfCrossed } from "./inventory-low-stock.notification";

export async function createInventory(
  input: CreateInventoryInput,
) {
  return prisma.$transaction(async (tx) => {
    const variant = await tx.productVariant.findUnique({
      where: { id: input.productVariantId },
    });

    if (!variant) {
      throw new AppError("Product variant not found", 404);
    }

    if (!variant.isActive) {
      throw new AppError("Product variant is inactive", 400);
    }

    const existingInventory = await tx.inventory.findUnique({
      where: { productVariantId: input.productVariantId },
    });

    if (existingInventory) {
      throw new AppError(
        "Inventory already exists for this product variant",
        409,
      );
    }

    const inventory = await tx.inventory.create({
      data: {
        productVariantId: input.productVariantId,
        quantity: input.quantity,
        reservedQuantity: 0,
        lowStockThreshold: input.lowStockThreshold ?? 5,
      },
    });

    if (input.quantity > 0) {
      const storage = await tx.warehouseLocation.findFirst({
        where: { code: "LEGACY-STORAGE", type: "STORAGE", isActive: true },
        orderBy: { createdAt: "asc" },
      });
      if (!storage) {
        throw new AppError("No active storage location is configured for opening inventory", 409);
      }
      await tx.inventoryLocationBalance.create({
        data: {
          locationId: storage.id,
          productVariantId: input.productVariantId,
          quantity: input.quantity,
        },
      });
      await applyFifoLocationDelta(tx, { locationId: storage.id, productVariantId: input.productVariantId, delta: input.quantity, reference: `OPENING-${inventory.id}` });
      await tx.inventoryLocationMovement.create({
        data: {
          productVariantId: input.productVariantId,
          destinationLocationId: storage.id,
          quantity: input.quantity,
          movementType: "OPENING_BALANCE",
          referenceType: "INVENTORY",
          referenceId: inventory.id,
          reason: "Initial inventory quantity assigned to legacy storage",
        },
      });
    }

    await publishInventoryLowStockIfCrossed(
      tx,
      {
        id: inventory.id,
        quantity: inventory.lowStockThreshold + 1,
        reservedQuantity: 0,
        quarantineQuantity: 0,
        lowStockThreshold: inventory.lowStockThreshold,
      },
      inventory,
    );

    return inventory;
  });
}

const ACTIVE_PAYMENT_STATUSES = [
  "PENDING",
  "INITIALIZATION_UNKNOWN",
  "PROCESSING",
  "SUCCESS",
] as const;

/**
 * Expires overdue inventory reservations in bounded batches.
 *
 * Orders are locked before their payment/reservation state is inspected so
 * this job cannot race payment initialization, verification, or cancellation.
 * Reservations belonging to active or uncertain payments are deliberately
 * left untouched until payment reconciliation establishes a terminal state.
 */
export async function expireStaleInventoryReservations(options?: {
  limit?: number;
  now?: Date;
  orderIds?: string[];
}) {
  const limit = Math.min(Math.max(options?.limit ?? 100, 1), 500);
  const now = options?.now ?? new Date();

  if (Number.isNaN(now.getTime())) {
    throw new AppError("Invalid reservation expiry timestamp", 400);
  }

  const candidates = await prisma.inventoryReservation.findMany({
    where: {
      status: "PENDING",
      expiresAt: { lte: now },
      ...(options?.orderIds
        ? { orderId: { in: options.orderIds } }
        : {}),
    },
    select: {
      id: true,
      orderId: true,
    },
    orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
    take: limit,
  });

  let expired = 0;
  let skipped = 0;

  for (const candidate of candidates) {
    const result = await prisma.$transaction(
      async (tx) => {
        // SKIP LOCKED lets concurrent workers divide the batch safely.
        const lockedOrders = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id
          FROM orders
          WHERE id = ${candidate.orderId}::uuid
          FOR UPDATE SKIP LOCKED
        `;

        if (lockedOrders.length === 0) {
          return "SKIPPED" as const;
        }

        const order = await tx.order.findUnique({
          where: { id: candidate.orderId },
          select: {
            status: true,
            payments: {
              select: { status: true },
            },
          },
        });

        if (!order || order.status !== "PENDING") {
          return "SKIPPED" as const;
        }

        // A payment that may still settle must retain its inventory claim.
        if (
          order.payments.some((payment) =>
            ACTIVE_PAYMENT_STATUSES.includes(
              payment.status as (typeof ACTIVE_PAYMENT_STATUSES)[number],
            ),
          )
        ) {
          return "SKIPPED" as const;
        }

        const reservation = await tx.inventoryReservation.findFirst({
          where: {
            id: candidate.id,
            orderId: candidate.orderId,
            status: "PENDING",
            expiresAt: { lte: now },
          },
        });

        if (!reservation) {
          return "SKIPPED" as const;
        }

        const markedExpired = await tx.inventoryReservation.updateMany({
          where: {
            id: reservation.id,
            status: "PENDING",
            expiresAt: { lte: now },
          },
          data: {
            status: "EXPIRED",
            releasedAt: now,
          },
        });

        if (markedExpired.count !== 1) {
          return "SKIPPED" as const;
        }

        const inventoryReleased = await tx.inventory.updateMany({
          where: {
            id: reservation.inventoryId,
            reservedQuantity: { gte: reservation.quantity },
          },
          data: {
            reservedQuantity: { decrement: reservation.quantity },
          },
        });

        if (inventoryReleased.count !== 1) {
          throw new AppError(
            "Inventory reservation could not be released safely",
            409,
          );
        }
        await tx.inventorySerialUnit.updateMany({
          where: { reservationId: reservation.id, status: "RESERVED" },
          data: { reservationId: null, status: "AVAILABLE" },
        });

        return "EXPIRED" as const;
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      },
    );

    if (result === "EXPIRED") expired += 1;
    else skipped += 1;
  }

  return {
    scanned: candidates.length,
    expired,
    skipped,
    hasMore: candidates.length === limit,
  };
}


export async function getStockAvailabilityReport(staffAccountId: string, warehouseId?: string) {
  const assignments = await prisma.warehouseStaffAssignment.findMany({
    where: { staffAccountId, isActive: true },
    select: { warehouseId: true },
  });
  const assignedIds = assignments.map(item => item.warehouseId);
  if (warehouseId && assignedIds.length && !assignedIds.includes(warehouseId)) {
    throw new AppError("You are not assigned to this warehouse", 403);
  }
  const scopedWarehouseIds = warehouseId ? [warehouseId] : assignedIds;
  const locationFilter = {
    isActive: true,
    warehouse: { isActive: true, ...(scopedWarehouseIds.length ? { id: { in: scopedWarehouseIds } } : {}) },
  };
  const inventories = await prisma.inventory.findMany({
    where: { productVariant: { isActive: true } },
    include: {
      productVariant: {
        include: {
          product: { include: { category: true } },
          locationBalances: {
            where: { location: locationFilter },
            include: { location: { include: { warehouse: { select: { id: true, code: true, name: true } } } } },
          },
          purchaseOrderLines: {
            where: { purchaseOrder: { status: { in: ["OPEN", "PARTIALLY_RECEIVED"] } } },
            include: {
              purchaseOrder: { select: { reference: true, status: true, expectedDeliveryDate: true } },
              receiptLines: { select: { acceptedQuantity: true } },
            },
          },
        },
      },
    },
    orderBy: { productVariant: { sku: "asc" } },
  });
  const storageBalances = inventories.map(item => item.productVariant.locationBalances.filter(balance => balance.location.type === "STORAGE"));
  const locationIds = storageBalances.flatMap(balances => balances.map(balance => balance.locationId));
  const expiryTrackedVariantIds = inventories.filter(item => item.productVariant.product.category.requiresExpiryTracking).map(item => item.productVariantId);
  const [eligibleExpiryBalances, expiredExpiryBalances] = expiryTrackedVariantIds.length && locationIds.length ? await Promise.all([
    prisma.inventoryBatchLocationBalance.findMany({
      where: { locationId: { in: locationIds }, quantity: { gt: 0 }, batch: { productVariantId: { in: expiryTrackedVariantIds }, expiryDate: { gt: new Date() } } },
      select: { locationId: true, quantity: true, batch: { select: { productVariantId: true } } },
    }),
    prisma.inventoryBatchLocationBalance.findMany({
      where: { locationId: { in: locationIds }, quantity: { gt: 0 }, batch: { productVariantId: { in: expiryTrackedVariantIds }, expiryDate: { lte: new Date() } } },
      select: { locationId: true, quantity: true, batch: { select: { productVariantId: true } } },
    }),
  ]) : [[], []];
  const eligibleByVariantLocation = new Map<string, number>();
  for (const balance of eligibleExpiryBalances) {
    const key = `${balance.batch.productVariantId}:${balance.locationId}`;
    eligibleByVariantLocation.set(key, (eligibleByVariantLocation.get(key) ?? 0) + balance.quantity);
  }
  const expiredByVariant = new Map<string, number>();
  for (const balance of expiredExpiryBalances) {
    const key = balance.batch.productVariantId;
    expiredByVariant.set(key, (expiredByVariant.get(key) ?? 0) + balance.quantity);
  }
  const allocations = locationIds.length ? await prisma.inventoryReservationAllocation.findMany({
    where: { locationId: { in: locationIds }, reservation: { status: { in: ["PENDING", "CONFIRMED"] } } },
    select: {
      locationId: true,
      quantity: true,
      pickedQuantity: true,
      reservation: { select: { inventory: { select: { productVariantId: true } } } },
    },
  }) : [];
  const reservedByVariantLocation = new Map<string, number>();
  for (const allocation of allocations) {
    const key = `${allocation.reservation.inventory.productVariantId}:${allocation.locationId}`;
    reservedByVariantLocation.set(key, (reservedByVariantLocation.get(key) ?? 0) + Math.max(0, allocation.quantity - allocation.pickedQuantity));
  }
  return inventories.map(inventory => {
    const variantBalances = inventory.productVariant.locationBalances;
    const quarantine = variantBalances.filter(balance => balance.location.type === "QUARANTINE").reduce((sum, balance) => sum + balance.quantity, 0);
    const locations = variantBalances.filter(balance => balance.location.type === "STORAGE").map(balance => ({
      locationId: balance.locationId,
      locationCode: balance.location.code,
      locationName: balance.location.name,
      warehouse: balance.location.warehouse,
      onHand: inventory.productVariant.product.category.requiresExpiryTracking
        ? (eligibleByVariantLocation.get(`${inventory.productVariantId}:${balance.locationId}`) ?? 0)
        : balance.quantity,
      reserved: reservedByVariantLocation.get(`${inventory.productVariantId}:${balance.locationId}`) ?? 0,
      available: Math.max(0, (inventory.productVariant.product.category.requiresExpiryTracking
        ? (eligibleByVariantLocation.get(`${inventory.productVariantId}:${balance.locationId}`) ?? 0)
        : balance.quantity) - (reservedByVariantLocation.get(`${inventory.productVariantId}:${balance.locationId}`) ?? 0)),
    }));
    const onHand = locations.reduce((sum, location) => sum + location.onHand, 0);
    const reserved = locations.reduce((sum, location) => sum + location.reserved, 0);
    const available = Math.max(0, onHand - reserved);
    const inbound = inventory.productVariant.purchaseOrderLines.map(line => ({
      reference: line.purchaseOrder.reference,
      status: line.purchaseOrder.status,
      expectedDeliveryDate: line.purchaseOrder.expectedDeliveryDate,
      remainingQuantity: Math.max(0, line.orderedQuantity - line.receiptLines.reduce((sum, receipt) => sum + receipt.acceptedQuantity, 0)),
    })).filter(line => line.remainingQuantity > 0);
    return {
      inventoryId: inventory.id,
      productId: inventory.productVariant.productId,
      productName: inventory.productVariant.product.name,
      category: inventory.productVariant.product.category.name,
      variantId: inventory.productVariantId,
      variantName: inventory.productVariant.name,
      sku: inventory.productVariant.sku,
      onHand,
      reserved,
      quarantine,
      expiredQuantity: expiredByVariant.get(inventory.productVariantId) ?? 0,
      available,
      lowStockThreshold: inventory.lowStockThreshold,
      inboundQuantity: inbound.reduce((sum, line) => sum + line.remainingQuantity, 0),
      locations,
      inbound,
      isLowStock: available <= inventory.lowStockThreshold,
    };
  });
}

export async function getReplenishmentReport(staffAccountId: string, warehouseId?: string) {
  const availability = await getStockAvailabilityReport(staffAccountId, warehouseId);
  return availability
    .filter(item => item.available <= item.lowStockThreshold)
    .map(item => ({
      ...item,
      suggestedOrderQuantity: Math.max(0, item.lowStockThreshold * 2 - item.available - item.inboundQuantity),
      replenishmentStatus: item.inboundQuantity > 0 ? "ON_ORDER" : "NEEDS_REORDER",
    }))
    .sort((a, b) => a.available - a.lowStockThreshold - (b.available - b.lowStockThreshold));
}


export async function getInventoryExpiryReport(staffAccountId: string, warehouseId?: string) {
  const assignments = await prisma.warehouseStaffAssignment.findMany({
    where: { staffAccountId, isActive: true },
    select: { warehouseId: true },
  });
  const assignedIds = assignments.map(item => item.warehouseId);
  if (warehouseId && assignedIds.length && !assignedIds.includes(warehouseId)) {
    throw new AppError("You are not assigned to this warehouse", 403);
  }
  const warehouseIds = warehouseId ? [warehouseId] : assignedIds;
  const now = new Date();
  const cutoff = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const batches = await prisma.inventoryBatch.findMany({
    where: {
      OR: [
        { expiryDate: { not: null } },
        { expiryDate: null, productVariant: { product: { category: { requiresExpiryTracking: true } } } },
      ],
      balances: { some: { quantity: { gt: 0 }, location: { isActive: true, warehouse: { isActive: true, ...(warehouseIds.length ? { id: { in: warehouseIds } } : {}) } } } },
    },
    include: {
      productVariant: { select: { id: true, sku: true, name: true, product: { select: { name: true, category: { select: { name: true, requiresExpiryTracking: true } } } } } },
      balances: {
        where: { quantity: { gt: 0 }, location: { isActive: true, warehouse: { isActive: true, ...(warehouseIds.length ? { id: { in: warehouseIds } } : {}) } } },
        include: { location: { include: { warehouse: { select: { id: true, code: true, name: true } } } } },
      },
    },
    orderBy: [{ expiryDate: "asc" }, { receivedAt: "asc" }],
  });
  return batches.flatMap(batch => batch.balances.map(balance => ({
    batchId: batch.id,
    batchNumber: batch.batchNumber,
    expiryDate: batch.expiryDate,
    status: !batch.expiryDate ? "MISSING_EXPIRY" : batch.expiryDate < now ? "EXPIRED" : batch.expiryDate <= cutoff ? "EXPIRING_SOON" : "VALID",
    productName: batch.productVariant.product.name,
    variantName: batch.productVariant.name,
    sku: batch.productVariant.sku,
    category: batch.productVariant.product.category.name,
    requiresExpiryTracking: batch.productVariant.product.category.requiresExpiryTracking,
    warehouse: balance.location.warehouse,
    locationCode: balance.location.code,
    locationName: balance.location.name,
    quantity: balance.quantity,
    receivedAt: batch.receivedAt,
  })));
}


export async function listInventorySerialUnits(input: {
  staffAccountId: string;
  page: number;
  limit: number;
  warehouseId?: string;
  status?: "RECEIVING" | "RESERVED" | "IN_TRANSIT" | "AVAILABLE" | "QUARANTINED" | "PICKED" | "SOLD" | "WRITTEN_OFF";
  search?: string;
}) {
  const assignments = await prisma.warehouseStaffAssignment.findMany({
    where: { staffAccountId: input.staffAccountId, isActive: true },
    select: { warehouseId: true },
  });
  const assignedIds = assignments.map(item => item.warehouseId);
  if (input.warehouseId && assignedIds.length && !assignedIds.includes(input.warehouseId)) {
    throw new AppError("You are not assigned to this warehouse", 403);
  }
  const filters: Prisma.InventorySerialUnitWhereInput[] = [];
  if (input.status) filters.push({ status: input.status });
  if (input.search) filters.push({ OR: [
    { serialNumber: { contains: input.search, mode: "insensitive" } },
    { productVariant: { sku: { contains: input.search, mode: "insensitive" } } },
    { productVariant: { product: { name: { contains: input.search, mode: "insensitive" } } } },
  ] });
  const warehouseIds = input.warehouseId ? [input.warehouseId] : assignedIds;
  if (warehouseIds.length) filters.push({ OR: [
    { location: { is: { warehouseId: { in: warehouseIds } } } },
    { packageItemPick: { is: { location: { warehouseId: { in: warehouseIds } } } } },
    { transferLine: { is: { sourceLocation: { warehouseId: { in: warehouseIds } } } } },
    { transferLine: { is: { destinationLocation: { warehouseId: { in: warehouseIds } } } } },
    { goodsReceiptLine: { goodsReceipt: { warehouseId: { in: warehouseIds } } } },
  ] });
  const where: Prisma.InventorySerialUnitWhereInput = filters.length ? { AND: filters } : {};
  const [items, total] = await prisma.$transaction([
    prisma.inventorySerialUnit.findMany({
      where,
      include: {
        productVariant: { select: { sku: true, name: true, product: { select: { name: true, category: { select: { name: true } } } } } },
        batch: { select: { batchNumber: true, expiryDate: true } },
        location: { include: { warehouse: { select: { id: true, code: true, name: true } } } },
        packageItemPick: { include: { location: { include: { warehouse: { select: { id: true, code: true, name: true } } } }, packageItem: { select: { packageId: true } } } },
        transferLine: { include: { sourceLocation: { include: { warehouse: { select: { id: true, code: true, name: true } } } }, destinationLocation: { include: { warehouse: { select: { id: true, code: true, name: true } } } } } },
      },
      orderBy: [{ receivedAt: "desc" }, { serialNumber: "asc" }],
      skip: (input.page - 1) * input.limit,
      take: input.limit,
    }),
    prisma.inventorySerialUnit.count({ where }),
  ]);
  return { items, pagination: { page: input.page, limit: input.limit, total, pages: Math.ceil(total / input.limit) } };
}
