import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import type { CreateInventoryReservationInput } from "./inventory-reservation.validation";
import { publishInventoryLowStockIfCrossed } from "./inventory-low-stock.notification";
import { finalizeOrderInventory } from "./inventory-finalization.service";
import { expireStaleInventoryReservations } from "./inventory.service";
import { allocateReservationLocations } from "./inventory-location-allocation.service";

const RESERVATION_DURATION_MINUTES = 15;

export async function createInventoryReservation(
  input: CreateInventoryReservationInput,
) {
  return prisma.$transaction(async (tx) => {
    const lockedOrders = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM orders WHERE id = ${input.orderId}::uuid FOR UPDATE
    `;
    if (lockedOrders.length === 0) throw new AppError("Order not found", 404);

    const order = await tx.order.findUnique({
      where: { id: input.orderId },
      include: { items: true, payments: { select: { status: true } } },
    });
    if (!order) throw new AppError("Order not found", 404);
    if (order.status !== "PENDING") {
      throw new AppError("Reservations can only be created for pending orders", 409);
    }
    if (order.payments.some((payment) =>
      ["PENDING", "INITIALIZATION_UNKNOWN", "PROCESSING", "SUCCESS"].includes(payment.status),
    )) {
      throw new AppError("An active payment already exists; use the checkout payment workflow", 409);
    }

    const inventory = await tx.inventory.findUnique({ where: { id: input.inventoryId } });
    if (!inventory) throw new AppError("Inventory not found", 404);

    const expectedQuantity = order.items
      .filter((item) => item.productVariantId === inventory.productVariantId)
      .reduce((total, item) => total + item.quantity, 0);
    if (expectedQuantity !== input.quantity) {
      throw new AppError("Reservation quantity must exactly match this order's item quantity", 400);
    }

    const existingReservation = await tx.inventoryReservation.findUnique({
      where: { orderId_inventoryId: { orderId: input.orderId, inventoryId: input.inventoryId } },
    });
    if (existingReservation) {
      throw new AppError("A reservation already exists for this order and inventory", 409);
    }

    const updatedInventory = await tx.$queryRaw<Array<{ id: string }>>`
      UPDATE inventory
      SET "reservedQuantity" = "reservedQuantity" + ${input.quantity}
      WHERE id = ${input.inventoryId}::uuid
        AND quantity - "reservedQuantity" - "quarantineQuantity" >= ${input.quantity}
      RETURNING id
    `;
    if (updatedInventory.length === 0) {
      throw new AppError("Insufficient inventory available for reservation", 409);
    }

    const expiresAt = new Date(Date.now() + RESERVATION_DURATION_MINUTES * 60 * 1000);
    const reservation = await tx.inventoryReservation.create({
      data: {
        orderId: input.orderId,
        inventoryId: input.inventoryId,
        quantity: input.quantity,
        status: "PENDING",
        expiresAt,
      },
    });
    await allocateReservationLocations(
      tx,
      reservation.id,
      inventory.productVariantId,
      input.quantity,
      order.deliveryZoneId,
    );

    const updatedInventoryRecord = await tx.inventory.findUnique({
      where: { id: input.inventoryId },
    });
    if (updatedInventoryRecord) {
      await publishInventoryLowStockIfCrossed(tx, inventory, updatedInventoryRecord);
    }
    return { reservation, inventory: updatedInventoryRecord };
  }, { isolationLevel: "Serializable" });
}

export async function confirmInventoryReservation(reservationId: string) {
  return prisma.$transaction(async (tx) => {
    const existingReservation = await tx.inventoryReservation.findUnique({
      where: { id: reservationId },
    });
    if (!existingReservation) throw new AppError("Reservation not found", 404);

    const lockedOrders = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM orders WHERE id = ${existingReservation.orderId}::uuid FOR UPDATE
    `;
    if (lockedOrders.length === 0) throw new AppError("Order not found", 404);

    const order = await tx.order.findUnique({
      where: { id: existingReservation.orderId },
      include: { payments: { select: { status: true } } },
    });
    if (!order) throw new AppError("Order not found", 404);
    if (!order.payments.some((payment) => payment.status === "SUCCESS")) {
      throw new AppError("A reservation can only be confirmed after successful payment verification", 409);
    }

    await finalizeOrderInventory(tx, order.id);
    const reservation = await tx.inventoryReservation.findUnique({
      where: { id: reservationId },
    });
    const inventory = reservation
      ? await tx.inventory.findUnique({ where: { id: reservation.inventoryId } })
      : null;
    const movement = await tx.stockMovement.findFirst({
      where: {
        reference: order.id,
        type: "SOLD",
        ...(reservation ? { inventoryId: reservation.inventoryId } : {}),
      },
      orderBy: { createdAt: "desc" },
    });
    return { reservation, inventory, movement };
  }, { isolationLevel: "Serializable" });
}

export async function releaseInventoryReservation(reservationId: string) {
  return prisma.$transaction(async (tx) => {
    const existingReservation = await tx.inventoryReservation.findUnique({
      where: { id: reservationId },
    });
    if (!existingReservation) throw new AppError("Reservation not found", 404);

    const lockedOrders = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM orders WHERE id = ${existingReservation.orderId}::uuid FOR UPDATE
    `;
    if (lockedOrders.length === 0) throw new AppError("Order not found", 404);

    const order = await tx.order.findUnique({
      where: { id: existingReservation.orderId },
      include: { payments: { select: { status: true } } },
    });
    if (!order) throw new AppError("Order not found", 404);
    if (order.payments.some((payment) =>
      ["PENDING", "INITIALIZATION_UNKNOWN", "PROCESSING", "SUCCESS"].includes(payment.status),
    )) {
      throw new AppError("Inventory cannot be released while a payment is active, uncertain, or successful", 409);
    }
    if (order.status !== "PENDING" && order.status !== "CANCELLED") {
      throw new AppError("Inventory cannot be released for an order in its current state", 409);
    }

    const reservation = await tx.inventoryReservation.findUnique({
      where: { id: reservationId },
    });
    if (!reservation) throw new AppError("Reservation not found", 404);
    if (reservation.status !== "PENDING") {
      throw new AppError("Reservation has already been processed or cannot be released", 409);
    }

    const now = new Date();
    const released = await tx.inventoryReservation.updateMany({
      where: { id: reservationId, orderId: reservation.orderId, status: "PENDING" },
      data: { status: "RELEASED", releasedAt: now },
    });
    if (released.count !== 1) throw new AppError("Reservation changed before release", 409);

    const updatedInventory = await tx.inventory.updateMany({
      where: { id: reservation.inventoryId, reservedQuantity: { gte: reservation.quantity } },
      data: { reservedQuantity: { decrement: reservation.quantity } },
    });
    if (updatedInventory.count !== 1) throw new AppError("Reserved inventory is inconsistent", 409);
    await tx.inventorySerialUnit.updateMany({
      where: { reservationId, status: "RESERVED" },
      data: { reservationId: null, status: "AVAILABLE" },
    });

    const releasedReservation = await tx.inventoryReservation.findUnique({
      where: { id: reservationId },
    });
    const inventory = await tx.inventory.findUnique({
      where: { id: reservation.inventoryId },
    });
    return { reservation: releasedReservation, inventory };
  }, { isolationLevel: "Serializable" });
}

export async function expireInventoryReservations() {
  const result = await expireStaleInventoryReservations({ limit: 500 });
  return { expiredCount: result.expired };
}
