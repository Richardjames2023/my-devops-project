import { Prisma } from "@prisma/client";
import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import type { StaffOrderListQuery } from "./staff-order.validation";

export async function listStaffOrders(query: StaffOrderListQuery) {
  const where: Prisma.OrderWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.paymentStatus
      ? { payments: { some: { status: query.paymentStatus } } }
      : {}),
    ...(query.from || query.to
      ? {
          createdAt: {
            ...(query.from ? { gte: query.from } : {}),
            ...(query.to ? { lte: query.to } : {}),
          },
        }
      : {}),
    ...(query.search
      ? {
          OR: [
            { orderNumber: { contains: query.search, mode: "insensitive" } },
            { customerName: { contains: query.search, mode: "insensitive" } },
            { customerEmail: { contains: query.search, mode: "insensitive" } },
            { customerPhone: { contains: query.search, mode: "insensitive" } },
            { user: { is: { email: { contains: query.search, mode: "insensitive" } } } },
            { user: { is: { firstName: { contains: query.search, mode: "insensitive" } } } },
            { user: { is: { lastName: { contains: query.search, mode: "insensitive" } } } },
          ],
        }
      : {}),
  };

  const [orders, total] = await prisma.$transaction([
    prisma.order.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      select: {
        id: true,
        orderNumber: true,
        status: true,
        customerName: true,
        customerEmail: true,
        customerPhone: true,
        subtotal: true,
        discountAmount: true,
        deliveryFee: true,
        totalAmount: true,
        currency: true,
        shippingAddress: true,
        assignedStaffAccountId: true,
        assignedStaffAccount: { select: { id: true, firstName: true, lastName: true, email: true } },
        heldAt: true,
        holdReason: true,
        createdAt: true,
        updatedAt: true,
        user: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        items: {
          select: {
            id: true,
            productName: true,
            variantName: true,
            sku: true,
            quantity: true,
            totalPrice: true,
          },
        },
        payments: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: {
            id: true,
            provider: true,
            status: true,
            amount: true,
            currency: true,
            createdAt: true,
            paidAt: true,
          },
        },
        fulfillment: {
          select: {
            id: true,
            status: true,
            packages: {
              select: {
                id: true,
                status: true,
                trackingNumber: true,
                delivery: {
                  select: { id: true, status: true, provider: true },
                },
              },
            },
          },
        },
      },
    }),
    prisma.order.count({ where }),
  ]);

  return {
    orders,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function getStaffOrder(orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      assignedStaffAccount: { select: { id: true, firstName: true, lastName: true, email: true } },
      user: {
        select: { id: true, firstName: true, lastName: true, email: true },
      },
      items: {
        select: {
          id: true,
          orderId: true,
          productVariantId: true,
          productName: true,
          variantName: true,
          sku: true,
          quantity: true,
          unitPrice: true,
          discountAmount: true,
          totalPrice: true,
          hasWarranty: true,
          warrantyDuration: true,
          warrantyTerms: true,
          warrantyStartedAt: true,
          warrantyExpiresAt: true,
          createdAt: true,
        },
      },
      payments: { orderBy: { createdAt: "desc" } },
      inventoryReservations: { orderBy: [{ expiresAt: "asc" }, { inventoryId: "asc" }] },
      fulfillment: {
        include: {
          packages: {
            orderBy: { createdAt: "asc" },
            include: {
              items: {
                include: {
                  orderItem: {
                    select: {
                      id: true,
                      orderId: true,
                      productVariantId: true,
                      productName: true,
                      variantName: true,
                      sku: true,
                      quantity: true,
                      unitPrice: true,
                      discountAmount: true,
                      totalPrice: true,
                      hasWarranty: true,
                      warrantyDuration: true,
                      warrantyTerms: true,
                      warrantyStartedAt: true,
                      warrantyExpiresAt: true,
                      createdAt: true,
                    },
                  },
                },
              },
              delivery: {
                include: {
                  attempts: { orderBy: { attemptedAt: "desc" } },
                  assignedStaff: {
                    select: { id: true, firstName: true, lastName: true, email: true },
                  },
                },
              },
            },
          },
        },
      },
      returnRequests: {
        orderBy: { createdAt: "desc" },
        include: { items: true, evidence: true },
      },
      refunds: {
        orderBy: { createdAt: "desc" },
        include: { items: true },
      },
      couponRedemption: true,
    },
  });

  if (!order) {
    throw new AppError("Order not found", 404);
  }

  const auditLogs = await prisma.auditLog.findMany({
    where: { entity: "Order", entityId: orderId },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      user: { select: { id: true, firstName: true, lastName: true, email: true } },
      staffAccount: {
        select: { id: true, firstName: true, lastName: true, email: true },
      },
    },
  });

  return { ...order, auditLogs };
}


export async function assignStaffOrder(orderId: string, staffAccountId: string | null, actorStaffAccountId: string) {
  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: orderId }, select: { id: true, orderNumber: true, assignedStaffAccountId: true } });
    if (!order) throw new AppError("Order not found", 404);
    if (staffAccountId) {
      const staff = await tx.staffAccount.findUnique({ where: { id: staffAccountId }, select: { id: true, status: true } });
      if (!staff || staff.status !== "ACTIVE") throw new AppError("Choose an active staff account", 400);
    }
    const updated = await tx.order.update({
      where: { id: orderId },
      data: { assignedStaffAccountId: staffAccountId },
      select: { id: true, orderNumber: true, assignedStaffAccountId: true, assignedStaffAccount: { select: { id: true, firstName: true, lastName: true, email: true } } },
    });
    await tx.auditLog.create({ data: {
      staffAccountId: actorStaffAccountId, action: "ORDER_STAFF_ASSIGNED", entity: "Order", entityId: orderId,
      oldValues: { assignedStaffAccountId: order.assignedStaffAccountId },
      newValues: { assignedStaffAccountId: staffAccountId },
    } });
    return updated;
  });
}

export async function setStaffOrderHold(orderId: string, reason: string | null, actorStaffAccountId: string) {
  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: orderId }, select: { id: true, orderNumber: true, status: true, heldAt: true, holdReason: true } });
    if (!order) throw new AppError("Order not found", 404);
    if (reason && ["COMPLETED", "CANCELLED"].includes(order.status)) throw new AppError("Completed or cancelled orders cannot be put on hold", 409);
    if (reason && order.heldAt) throw new AppError("Order is already on hold", 409);
    if (!reason && !order.heldAt) throw new AppError("Order is not currently on hold", 409);
    const updated = await tx.order.update({
      where: { id: orderId },
      data: reason ? { heldAt: new Date(), holdReason: reason } : { heldAt: null, holdReason: null },
      select: { id: true, orderNumber: true, heldAt: true, holdReason: true },
    });
    await tx.auditLog.create({ data: {
      staffAccountId: actorStaffAccountId, action: reason ? "ORDER_PLACED_ON_HOLD" : "ORDER_HOLD_RELEASED", entity: "Order", entityId: orderId,
      oldValues: { heldAt: order.heldAt, holdReason: order.holdReason },
      newValues: { heldAt: updated.heldAt, holdReason: updated.holdReason },
    } });
    return updated;
  });
}

export async function addStaffOrderNote(orderId: string, note: string, actorStaffAccountId: string) {
  const order = await prisma.order.findUnique({ where: { id: orderId }, select: { id: true, orderNumber: true } });
  if (!order) throw new AppError("Order not found", 404);
  const log = await prisma.auditLog.create({
    data: {
      staffAccountId: actorStaffAccountId, action: "ORDER_INTERNAL_NOTE_ADDED", entity: "Order", entityId: orderId,
      newValues: { note },
    },
    select: { id: true, action: true, newValues: true, createdAt: true, staffAccount: { select: { id: true, firstName: true, lastName: true } } },
  });
  return log;
}
