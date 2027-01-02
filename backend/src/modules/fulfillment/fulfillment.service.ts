import { Prisma } from "@prisma/client";
import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import { assertWarehouseStaffAccess, getAccessibleWarehouseIds } from "../warehouse-receiving/warehouse-access.service";
import type {
  AllocatePackageInput,
  CreateFulfillmentInput,
  UpdatePackageStatusInput,
} from "./fulfillment.validation";

export async function listFulfillmentWorkQueue(staffAccountId: string, warehouseId?: string) {
  const accessibleWarehouseIds = await getAccessibleWarehouseIds(prisma, staffAccountId, warehouseId);
  const [blockedOrders, orders, warehouses] = await Promise.all([
    prisma.order.findMany({
      where: {
        status: "CONFIRMED",
        heldAt: null,
        OR: [
          { fulfillment: null },
          { fulfillment: { packages: { none: {} } } },
          { fulfillment: { packages: { some: { status: { in: ["PENDING", "PACKING", "PACKED"] } } } } },
        ],
        inventoryReservations: {
          some: {
            status: "CONFIRMED",
            locationAllocations: { none: {} },
            inventory: {
              productVariant: {
                locationBalances: {
                  some: {
                    location: {
                      warehouseId: { in: accessibleWarehouseIds },
                      type: "STORAGE",
                      isActive: true,
                      warehouse: { isActive: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
      orderBy: { createdAt: "asc" },
      take: 100,
      select: {
        id: true,
        orderNumber: true,
        customerName: true,
        customerEmail: true,
        createdAt: true,
        items: { select: { id: true, productName: true, variantName: true, sku: true, quantity: true, productVariantId: true } },
        inventoryReservations: {
          where: { status: "CONFIRMED", locationAllocations: { none: {} } },
          select: { id: true, quantity: true, inventory: { select: { productVariant: { select: { sku: true, name: true } } } } },
        },
      },
    }),
    prisma.order.findMany({
    where: {
      status: "CONFIRMED",
      heldAt: null,
      OR: [
        { fulfillment: null },
        { fulfillment: { packages: { none: {} } } },
        { fulfillment: { packages: { some: { status: { in: ["PENDING", "PACKING", "PACKED"] } } } } },
      ],
      inventoryReservations: {
        some: {
          status: "CONFIRMED",
          locationAllocations: { some: { location: { warehouseId: { in: accessibleWarehouseIds } } } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
    take: 100,
    include: {
      items: {
        select: {
          id: true,
          productName: true,
          variantName: true,
          sku: true,
          quantity: true,
          productVariantId: true,
        },
      },
      fulfillment: {
        include: {
          packages: {
            orderBy: { createdAt: "asc" },
            include: {
              delivery: { select: { id: true, status: true } },
              items: {
                include: {
                  orderItem: {
                    select: {
                      id: true,
                      productName: true,
                      variantName: true,
                      sku: true,
                      quantity: true,
                      productVariantId: true,
                    },
                  },
                  picks: {
                    include: {
                      location: {
                        include: {
                          warehouse: { select: { id: true, name: true } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      inventoryReservations: {
        where: {
          status: "CONFIRMED",
          locationAllocations: { some: { location: { warehouseId: { in: accessibleWarehouseIds } } } },
        },
        include: {
          inventory: { select: { productVariantId: true } },
          locationAllocations: {
            where: { location: { warehouseId: { in: accessibleWarehouseIds } } },
            include: {
              location: {
                include: {
                  warehouse: { select: { id: true, name: true } },
                },
              },
            },
          },
        },
      },
    },
  }),
    prisma.warehouse.findMany({
      where: { id: { in: accessibleWarehouseIds }, isActive: true },
      select: { id: true, name: true, code: true },
      orderBy: { name: "asc" },
    }),
  ]);
  return { orders, warehouses, blockedOrders };
}

export async function listReadyOrders() {
  return prisma.order.findMany({
    where: { status: "CONFIRMED", heldAt: null, fulfillment: null },
    orderBy: { createdAt: "asc" },
    take: 50,
    select: {
      id: true,
      orderNumber: true,
      customerName: true,
      customerEmail: true,
      createdAt: true,
      items: {
        select: {
          id: true,
          productName: true,
          variantName: true,
          sku: true,
          quantity: true,
        },
      },
    },
  });
}

export async function createFulfillment(input: CreateFulfillmentInput) {
  return prisma.$transaction(async (tx) => {
    // Serialize fulfillment creation and package allocation against the order.
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM orders WHERE id = ${input.orderId}::uuid FOR UPDATE`,
    );

    const order = await tx.order.findUnique({
      where: { id: input.orderId },
      include: { items: true, fulfillment: true },
    });

    if (!order) throw new AppError("Order not found", 404);
    if (order.heldAt) throw new AppError("Order is on hold and cannot enter fulfillment", 409);
    if (order.status !== "CONFIRMED") {
      throw new AppError(
        `Fulfillment cannot be created for an order with status ${order.status}`,
        400,
      );
    }
    if (order.fulfillment) {
      throw new AppError("Fulfillment already exists for this order", 409);
    }
    if (order.items.length === 0) {
      throw new AppError("Cannot create fulfillment for an order with no items", 400);
    }

    // Packages are deliberately created separately so staff can split an order
    // across multiple parcels instead of automatically placing every unit in one.
    return tx.fulfillment.create({
      data: { orderId: order.id, status: "PENDING" },
      include: { packages: { include: { items: true } } },
    });
  });
}

export async function allocatePackage(
  fulfillmentId: string,
  input: AllocatePackageInput,
) {
  return prisma.$transaction(async (tx) => {
    const fulfillment = await tx.fulfillment.findUnique({
      where: { id: fulfillmentId },
      select: { id: true, orderId: true, status: true },
    });
    if (!fulfillment) throw new AppError("Fulfillment not found", 404);

    // Every allocation for an order takes the same lock, preventing concurrent
    // requests from allocating the same remaining units into separate packages.
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM orders WHERE id = ${fulfillment.orderId}::uuid FOR UPDATE`,
    );

    // The order lock serializes allocation with delivery completion. Refresh the
    // fulfillment after acquiring it so a concurrent completion cannot leave us
    // acting on a stale status.
    const orderHold = await tx.order.findUnique({ where: { id: fulfillment.orderId }, select: { heldAt: true } });
    if (orderHold?.heldAt) throw new AppError("Order is on hold; package allocation is paused", 409);

    const lockedFulfillment = await tx.fulfillment.findUnique({
      where: { id: fulfillmentId },
      select: { id: true, orderId: true, status: true },
    });
    if (!lockedFulfillment) throw new AppError("Fulfillment not found", 404);

    const orderItems = await tx.orderItem.findMany({
      where: {
        orderId: fulfillment.orderId,
        id: { in: input.items.map((item) => item.orderItemId) },
      },
      select: { id: true, quantity: true },
    });

    if (orderItems.length !== input.items.length) {
      throw new AppError("One or more order items do not belong to this fulfillment", 400);
    }

    const alreadyAllocated = await tx.packageItem.groupBy({
      by: ["orderItemId"],
      where: { package: { fulfillmentId } },
      _sum: { quantity: true },
    });
    const allocatedByItem = new Map(
      alreadyAllocated.map((row) => [row.orderItemId, row._sum.quantity ?? 0]),
    );
    const orderedByItem = new Map(orderItems.map((item) => [item.id, item.quantity]));

    for (const allocation of input.items) {
      const ordered = orderedByItem.get(allocation.orderItemId)!;
      const allocated = allocatedByItem.get(allocation.orderItemId) ?? 0;
      if (allocated + allocation.quantity > ordered) {
        throw new AppError(
          `Allocation exceeds the remaining quantity for order item ${allocation.orderItemId}`,
          409,
        );
      }
    }

    if (!["PENDING", "PROCESSING", "PARTIALLY_FULFILLED"].includes(lockedFulfillment.status)) {
      throw new AppError("Packages cannot be allocated to a completed or cancelled fulfillment", 409);
    }

    const pkg = await tx.package.create({
      data: {
        fulfillmentId,
        status: "PENDING",
        ...(input.weight !== undefined && { weight: input.weight }),
        ...(input.dimensions !== undefined && { dimensions: input.dimensions as Prisma.InputJsonValue }),
        items: {
          create: input.items.map((item) => ({
            orderItemId: item.orderItemId,
            quantity: item.quantity,
          })),
        },
      },
      include: {
        items: {
          include: {
            orderItem: {
              select: {
                id: true,
                productName: true,
                variantName: true,
                sku: true,
                quantity: true,
                unitPrice: true,
                totalPrice: true,
              },
            },
          },
        },
      },
    });

    await tx.fulfillment.update({
      where: { id: fulfillmentId },
      data: {
        status: lockedFulfillment.status === "PARTIALLY_FULFILLED" ? "PARTIALLY_FULFILLED" : "PROCESSING",
        ...(lockedFulfillment.status === "PENDING" ? { startedAt: new Date() } : {}),
      },
    });

    return pkg;
  });
}

export async function updatePackageStatus(
  packageId: string,
  status: UpdatePackageStatusInput["status"],
) {
  return prisma.$transaction(async (tx) => {
    // Serialize package lifecycle changes with delivery creation, which takes
    // the same row lock when a package is handed to the courier.
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM packages WHERE id = ${packageId}::uuid FOR UPDATE`,
    );

    const pkg = await tx.package.findUnique({
      where: { id: packageId },
      include: { items: true },
    });

    if (!pkg) throw new AppError("Package not found", 404);

    const allowedTransitions: Record<string, string[]> = {
      PENDING: ["PACKING"],
      PACKING: ["PACKED"],
      PACKED: ["HANDED_TO_COURIER"],
      // Shipment progression is owned by the Delivery module after handover.
      HANDED_TO_COURIER: [],
      IN_TRANSIT: [],
      DELIVERED: [],
      LOST: [],
      DAMAGED: [],
      RETURNED: [],
    };

    const allowed = allowedTransitions[pkg.status] ?? [];
    if (!allowed.includes(status)) {
      throw new AppError(
        `Package cannot move from ${pkg.status} to ${status}`,
        400,
      );
    }
    if (status === "PACKING" && pkg.items.length === 0) {
      throw new AppError("An empty package cannot enter packing", 400);
    }
    if (status === "PACKING") {
      for (const item of pkg.items) {
        const picked = await tx.packageItemPick.aggregate({
          where: { packageItemId: item.id },
          _sum: { quantity: true },
        });
        if ((picked._sum.quantity ?? 0) !== item.quantity) {
          throw new AppError("Every package item must be fully picked before packing can begin", 409);
        }
      }
    }
    if (status === "PACKED") {
      for (const item of pkg.items) {
        const picked = await tx.packageItemPick.aggregate({
          where: { packageItemId: item.id },
          _sum: { quantity: true },
        });
        if ((picked._sum.quantity ?? 0) !== item.quantity) {
          throw new AppError("Every package item must be fully picked before the package can be marked packed", 409);
        }
      }
    }

    return tx.package.update({
      where: { id: packageId },
      data: { status },
    });
  });
}


export async function pickPackageItem(
  packageItemId: string,
  input: { locationId: string; quantity: number; idempotencyKey: string },
  staffAccountId: string,
) {
  return prisma.$transaction(async (tx) => {
    const replay = await tx.packageItemPick.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    });
    if (replay) {
      if (replay.packageItemId !== packageItemId) throw new AppError("Idempotency key was used for another package item", 409);
      return { pick: replay, replayed: true };
    }
    const item = await tx.packageItem.findUnique({
      where: { id: packageItemId },
      include: {
        orderItem: { select: { id: true, productVariantId: true, quantity: true } },
        package: { include: { fulfillment: { select: { orderId: true, status: true } } } },
      },
    });
    if (!item) throw new AppError("Package item not found", 404);
    const orderId = item.package.fulfillment.orderId;
    await tx.$queryRaw(Prisma.sql`SELECT id FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`);
    const orderHold = await tx.order.findUnique({ where: { id: orderId }, select: { heldAt: true } });
    if (orderHold?.heldAt) throw new AppError("Order is on hold; picking is paused", 409);
    const lockedItem = await tx.packageItem.findUnique({
      where: { id: packageItemId },
      include: { package: { include: { fulfillment: { select: { status: true } } } } },
    });
    if (!lockedItem) throw new AppError("Package item not found", 404);
    const packageRecord = await tx.package.findUnique({
      where: { id: lockedItem.packageId },
      select: { status: true },
    });
    if (!packageRecord || packageRecord.status !== "PENDING") {
      throw new AppError("Picking must be completed before packing begins", 409);
    }
    if (!["PROCESSING", "PARTIALLY_FULFILLED"].includes(lockedItem.package.fulfillment.status)) {
      throw new AppError("Picking is only available for active fulfillment", 409);
    }
    if (!Number.isSafeInteger(input.quantity) || input.quantity <= 0) {
      throw new AppError("Pick quantity must be a positive whole number", 400);
    }
    const previousPicks = await tx.packageItemPick.aggregate({
      where: { packageItemId },
      _sum: { quantity: true },
    });
    const pickedSoFar = previousPicks._sum.quantity ?? 0;
    if (pickedSoFar + input.quantity > item.quantity) {
      throw new AppError("Pick quantity exceeds the remaining package item quantity", 409);
    }

    const inventory = await tx.inventory.findUnique({
      where: { productVariantId: item.orderItem.productVariantId },
      select: { id: true },
    });
    if (!inventory) throw new AppError("Inventory not found for package item", 404);
    const reservation = await tx.inventoryReservation.findUnique({
      where: { orderId_inventoryId: { orderId, inventoryId: inventory.id } },
    });
    if (!reservation || reservation.status !== "CONFIRMED") {
      throw new AppError("Paid inventory reservation is not available for picking", 409);
    }
    const allocation = await tx.inventoryReservationAllocation.findUnique({
      where: { reservationId_locationId: { reservationId: reservation.id, locationId: input.locationId } },
    });
    if (!allocation || allocation.quantity - allocation.pickedQuantity < input.quantity) {
      throw new AppError("Pick quantity exceeds the unpicked allocation at this location", 409);
    }
    const location = await tx.warehouseLocation.findUnique({
      where: { id: input.locationId },
      select: { warehouseId: true, type: true, isActive: true },
    });
    if (!location?.isActive || location.type !== "STORAGE") {
      throw new AppError("Picking requires an active storage location", 409);
    }
    await assertWarehouseStaffAccess(tx, location.warehouseId, staffAccountId);
    const allocationClaim = await tx.inventoryReservationAllocation.updateMany({
      where: {
        id: allocation.id,
        pickedQuantity: { lte: allocation.quantity - input.quantity },
      },
      data: { pickedQuantity: { increment: input.quantity } },
    });
    if (allocationClaim.count !== 1) throw new AppError("Reservation allocation changed during picking", 409);

    const balance = await tx.inventoryLocationBalance.updateMany({
      where: {
        locationId: input.locationId,
        productVariantId: item.orderItem.productVariantId,
        quantity: { gte: input.quantity },
      },
      data: { quantity: { decrement: input.quantity } },
    });
    if (balance.count !== 1) throw new AppError("Warehouse location balance is insufficient for this pick", 409);

    const pick = await tx.packageItemPick.create({
      data: {
        packageItemId,
        locationId: input.locationId,
        pickedByStaffAccountId: staffAccountId,
        quantity: input.quantity,
        idempotencyKey: input.idempotencyKey,
      },
    });
    const trackingPolicy = await tx.productVariant.findUnique({
      where: { id: item.orderItem.productVariantId },
      select: { product: { select: { category: { select: { requiresExpiryTracking: true, requiresSerialTracking: true } } } } },
    });
    const expiryTracked = trackingPolicy?.product.category.requiresExpiryTracking ?? false;
    const serialTracked = trackingPolicy?.product.category.requiresSerialTracking ?? false;
    const reservedSerialUnits = await tx.inventorySerialUnit.findMany({
      where: {
        productVariantId: item.orderItem.productVariantId,
        locationId: input.locationId,
        status: "RESERVED",
        reservationId: reservation.id,
      },
      orderBy: expiryTracked
        ? [{ batch: { expiryDate: "asc" } }, { receivedAt: "asc" }, { serialNumber: "asc" }]
        : [{ receivedAt: "asc" }, { serialNumber: "asc" }],
      take: input.quantity,
      select: { id: true, batchId: true },
    });
    const serialIdentityTracked = serialTracked || reservedSerialUnits.length > 0;
    if (serialIdentityTracked) {
      if (reservedSerialUnits.length !== input.quantity || reservedSerialUnits.some(unit => !unit.batchId)) {
        throw new AppError("Serial-tracked stock does not have enough reserved unit identities for this pick", 409);
      }
      const quantitiesByBatch = new Map<string, number>();
      for (const unit of reservedSerialUnits) {
        const batchId = unit.batchId!;
        quantitiesByBatch.set(batchId, (quantitiesByBatch.get(batchId) ?? 0) + 1);
      }
      for (const [batchId, quantity] of quantitiesByBatch) {
        const batchBalance = await tx.inventoryBatchLocationBalance.findUnique({
          where: { batchId_locationId: { batchId, locationId: input.locationId } },
          include: { batch: true },
        });
        if (!batchBalance || batchBalance.quantity < quantity) {
          throw new AppError("Reserved serial batch quantity is inconsistent with the warehouse batch balance", 409);
        }
        const claimed = await tx.inventoryBatchLocationBalance.updateMany({
          where: { id: batchBalance.id, quantity: { gte: quantity } },
          data: { quantity: { decrement: quantity } },
        });
        if (claimed.count !== 1) throw new AppError("Serial batch changed while picking", 409);
        await tx.packageItemPickBatch.create({
          data: { pickId: pick.id, batchId, quantity, unitCost: batchBalance.batch.unitCost },
        });
      }
      await tx.inventorySerialUnit.updateMany({
        where: { id: { in: reservedSerialUnits.map(unit => unit.id) } },
        data: { locationId: null, status: "PICKED", reservationId: null, packageItemPickId: pick.id },
      });
    } else {
      const batchBalances = await tx.inventoryBatchLocationBalance.findMany({
        where: {
          locationId: input.locationId,
          quantity: { gt: 0 },
          batch: {
            productVariantId: item.orderItem.productVariantId,
            ...(expiryTracked ? { expiryDate: { gt: new Date() } } : {}),
          },
        },
        include: { batch: { select: { id: true, unitCost: true } } },
        orderBy: expiryTracked
          ? [{ batch: { expiryDate: "asc" } }, { batch: { receivedAt: "asc" } }, { batchId: "asc" }]
          : [{ batch: { receivedAt: "asc" } }, { batchId: "asc" }],
      });
      let batchQuantityRemaining = input.quantity;
      for (const batchBalance of batchBalances) {
        if (batchQuantityRemaining === 0) break;
        const consumed = Math.min(batchBalance.quantity, batchQuantityRemaining);
        const claimed = await tx.inventoryBatchLocationBalance.updateMany({
          where: { id: batchBalance.id, quantity: { gte: consumed } },
          data: { quantity: { decrement: consumed } },
        });
        if (claimed.count !== 1) throw new AppError("FIFO batch balance changed during picking", 409);
        await tx.packageItemPickBatch.create({
          data: { pickId: pick.id, batchId: batchBalance.batch.id, quantity: consumed, unitCost: batchBalance.batch.unitCost },
        });
        batchQuantityRemaining -= consumed;
      }
      if (batchQuantityRemaining > 0) {
        throw new AppError("FIFO cost layers do not cover this location's physical stock. Reconcile batch balances before picking.", 409);
      }
    }
    await tx.inventoryLocationMovement.create({
      data: {
        productVariantId: item.orderItem.productVariantId,
        sourceLocationId: input.locationId,
        quantity: input.quantity,
        movementType: "PICKED_FOR_ORDER",
        referenceType: "PACKAGE_ITEM",
        referenceId: packageItemId,
        idempotencyKey: input.idempotencyKey,
        actorStaffAccountId: staffAccountId,
        reason: "Paid stock picked from its reserved warehouse location",
      },
    });
    return { pick, replayed: false };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30_000 });
}
