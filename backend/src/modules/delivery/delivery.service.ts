import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import prisma from "../../infrastructure/prisma/client";
import { AppError } from "../../common/errors/AppError";
import type {
  CreateDeliveryInput,
  UpdateDeliveryStatusInput,
  CreateDeliveryAttemptInput,
} from "./delivery.validation";
import { completeDelivery } from "./delivery-completion.service";
import { publishNotificationEvent } from "../notifications/notification-outbox.publisher";

export async function createDelivery(input: CreateDeliveryInput) {
  return prisma.$transaction(async (tx) => {
    // Serialize delivery creation for a package; packageId is also unique on Delivery.
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM packages WHERE id = ${input.packageId}::uuid FOR UPDATE`,
    );

    const pkg = await tx.package.findUnique({
      where: { id: input.packageId },
      include: {
        delivery: true,
      },
    });

    if (!pkg) {
      throw new AppError("Package not found", 404);
    }

    if (pkg.delivery) {
      throw new AppError("Delivery already exists for this package", 409);
    }

    if (pkg.status !== "HANDED_TO_COURIER") {
      throw new AppError(
        `Delivery cannot be created for a package with status ${pkg.status}`,
        400,
      );
    }

    return tx.delivery.create({
      data: {
        packageId: pkg.id,
        status: "PENDING",
      },
    });
  });
}

export async function assignDelivery(
  deliveryId: string,
  staffAccountId: string,
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM deliveries WHERE id = ${deliveryId}::uuid FOR UPDATE`,
    );

    const delivery = await tx.delivery.findUnique({ where: { id: deliveryId } });
    if (!delivery) throw new AppError("Delivery not found", 404);
    if (delivery.channel !== "INTERNAL") {
      throw new AppError("Internal staff can only be assigned to internal deliveries", 409);
    }
    if (["DELIVERED", "CANCELLED", "RETURNED"].includes(delivery.status)) {
      throw new AppError("A closed delivery cannot be assigned", 409);
    }

    const agent = await tx.staffAccount.findFirst({
      where: {
        id: staffAccountId,
        status: "ACTIVE",
        roles: { some: { role: { name: "DELIVERY_AGENT" } } },
      },
      select: { id: true },
    });
    if (!agent) {
      throw new AppError("An active staff member with the DELIVERY_AGENT role is required", 400);
    }

    const updated = await tx.delivery.update({
      where: { id: delivery.id },
      data: {
        assignedStaffAccountId: agent.id,
        ...(delivery.status === "PENDING" || delivery.status === "FAILED"
          ? { status: "ASSIGNED" }
          : {}),
      },
    });

    // Persist the actionable agent alert in the same transaction as assignment.
    await publishNotificationEvent(tx, {
      eventType: "delivery.assigned",
      aggregateType: "DELIVERY",
      aggregateId: delivery.id,
      deduplicationKey: randomUUID(),
      payload: {
        deliveryId: delivery.id,
        assignedStaffAccountId: agent.id,
        previousStaffAccountId: delivery.assignedStaffAccountId,
      },
    });

    return updated;
  });
}

export type DispatchQueueFilters = {
  page: number;
  pageSize: number;
  search?: string;
  status?: "PENDING" | "ASSIGNED" | "PICKED_UP" | "IN_TRANSIT" | "OUT_FOR_DELIVERY" | "DELIVERED" | "FAILED" | "CANCELLED" | "RETURNED";
  channel?: "INTERNAL" | "EXTERNAL";
};

export async function listDispatchDeliveries(filters: DispatchQueueFilters) {
  const search = filters.search?.trim();
  const where: Prisma.DeliveryWhereInput = {
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.channel ? { channel: filters.channel } : {}),
    ...(search ? {
      package: {
        is: {
          fulfillment: {
            is: {
              order: {
                is: {
                  OR: [
                    { orderNumber: { contains: search, mode: "insensitive" } },
                    { customerName: { contains: search, mode: "insensitive" } },
                    { customerEmail: { contains: search, mode: "insensitive" } },
                    { customerPhone: { contains: search, mode: "insensitive" } },
                  ],
                },
              },
            },
          },
        },
      },
    } : {}),
  };

  const [items, total] = await prisma.$transaction([
    prisma.delivery.findMany({
      where,
      orderBy: { package: { fulfillment: { order: { createdAt: "desc" } } } },
      skip: (filters.page - 1) * filters.pageSize,
      take: filters.pageSize,
      include: {
        assignedStaff: { select: { id: true, firstName: true, lastName: true, email: true, status: true } },
        package: {
          include: {
            fulfillment: {
              include: {
                order: {
                  select: {
                    id: true, orderNumber: true, status: true, customerName: true,
                    customerEmail: true, customerPhone: true, shippingAddress: true, createdAt: true,
                  },
                },
              },
            },
          },
        },
        attempts: { orderBy: { attemptedAt: "desc" }, take: 3 },
      },
    }),
    prisma.delivery.count({ where }),
  ]);

  return {
    items,
    pagination: {
      page: filters.page,
      pageSize: filters.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / filters.pageSize)),
    },
  };
}

export async function listDeliveryAgents() {
  return prisma.staffAccount.findMany({
    where: {
      status: "ACTIVE",
      roles: { some: { role: { name: "DELIVERY_AGENT" } } },
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      status: true,
      phone: true,
      deliveryAgentProfile: {
        include: {
          hubAssignments: {
            where: { unassignedAt: null },
            include: { hub: true },
            take: 1,
          },
          vehicles: { where: { isActive: true }, orderBy: { createdAt: "desc" } },
        },
      },
      _count: {
        select: {
          assignedDeliveries: {
            where: { status: { in: ["ASSIGNED", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY"] } },
          },
        },
      },
    },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });
}

export async function listAssignedDeliveries(staffAccountId: string) {
  return prisma.delivery.findMany({
    where: { assignedStaffAccountId: staffAccountId },
    orderBy: { package: { fulfillment: { order: { createdAt: "desc" } } } },
    include: {
      package: {
        include: {
          fulfillment: {
            include: {
              order: {
                select: {
                  id: true,
                  orderNumber: true,
                  status: true,
                  shippingAddress: true,
                },
              },
            },
          },
        },
      },
      attempts: { orderBy: { attemptedAt: "desc" } },
    },
  });
}

type DeliveryActor = {
  staffAccountId: string;
  canManageAllDeliveries: boolean;
};

function assertDeliveryAssignment(
  delivery: { assignedStaffAccountId: string | null },
  actor?: DeliveryActor,
): void {
  if (
    actor &&
    !actor.canManageAllDeliveries &&
    delivery.assignedStaffAccountId !== actor.staffAccountId
  ) {
    // Do not disclose whether another agent's delivery exists.
    throw new AppError("Delivery not found", 404);
  }
}

export async function updateDeliveryStatus(
  deliveryId: string,
  status: UpdateDeliveryStatusInput["status"],
  actor?: DeliveryActor,
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw(
      Prisma.sql`
    SELECT id
    FROM deliveries
    WHERE id = ${deliveryId}::uuid
    FOR UPDATE
  `,
    );
    const delivery = await tx.delivery.findUnique({
      where: { id: deliveryId },
    });

    if (!delivery) {
      throw new AppError("Delivery not found", 404);
    }
    if (delivery.channel !== "INTERNAL") {
      throw new AppError("Internal delivery status updates cannot be used for external deliveries", 409);
    }
    assertDeliveryAssignment(delivery, actor);
    if (
      actor &&
      !actor.canManageAllDeliveries &&
      !["PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED", "FAILED"].includes(status)
    ) {
      throw new AppError("Delivery agents cannot perform this status transition", 403);
    }

    const allowedTransitions: Record<string, string[]> = {
      PENDING: ["ASSIGNED", "CANCELLED"],
      ASSIGNED: ["PICKED_UP", "CANCELLED"],
      PICKED_UP: ["IN_TRANSIT"],
      IN_TRANSIT: ["OUT_FOR_DELIVERY", "FAILED"],
      OUT_FOR_DELIVERY: ["DELIVERED", "FAILED"],
      DELIVERED: [],
      FAILED: ["ASSIGNED", "CANCELLED"],
      CANCELLED: [],
      RETURNED: [],
    };

    const allowed = allowedTransitions[delivery.status] ?? [];

    if (!allowed.includes(status)) {
      throw new AppError(
        `Delivery cannot move from ${delivery.status} to ${status}`,
        400,
      );
    }

    const now = new Date();

    // The shared service updates both Delivery and Package,
    // then checks whether warranties can be activated.
    if (status === "DELIVERED") {
      return completeDelivery(tx, delivery.id, now);
    }

    const updatedDelivery = await tx.delivery.update({
      where: { id: delivery.id },
      data: {
        status,
        ...(status === "PICKED_UP" && { shippedAt: now }),
      },
    });

    if (status === "FAILED") {
      await publishNotificationEvent(tx, {
        eventType: "delivery.exception",
        aggregateType: "DELIVERY",
        aggregateId: delivery.id,
        deduplicationKey: randomUUID(),
        payload: {
          deliveryId: delivery.id,
          previousStatus: delivery.status,
          status,
          failedAt: now.toISOString(),
        },
      });
    }

    // Once the courier has the parcel moving, mirror that state on the package.
    if (status === "IN_TRANSIT") {
      await tx.package.update({
        where: { id: delivery.packageId },
        data: { status: "IN_TRANSIT" },
      });
    }

    return updatedDelivery;
  });
}

export async function createDeliveryAttempt(
  deliveryId: string,
  input: CreateDeliveryAttemptInput,
  actor?: DeliveryActor,
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw(
      Prisma.sql`
    SELECT id
    FROM deliveries
    WHERE id = ${deliveryId}::uuid
    FOR UPDATE
  `,
    );
    const delivery = await tx.delivery.findUnique({
      where: { id: deliveryId },
    });

    if (!delivery) {
      throw new AppError("Delivery not found", 404);
    }
    if (delivery.channel !== "INTERNAL") {
      throw new AppError("Internal delivery attempts cannot be recorded for external deliveries", 409);
    }
    assertDeliveryAssignment(delivery, actor);

    if (delivery.status === "CANCELLED") {
      throw new AppError(
        "Cannot create an attempt for a cancelled delivery",
        400,
      );
    }

    if (delivery.status === "DELIVERED") {
      throw new AppError("Cannot create an attempt for a delivered order", 400);
    }

    if (input.status === "SUCCESSFUL" && delivery.status !== "OUT_FOR_DELIVERY") {
      throw new AppError(
        `A successful delivery attempt requires OUT_FOR_DELIVERY status; current status is ${delivery.status}`,
        400,
      );
    }

    const attempt = await tx.deliveryAttempt.create({
      data: {
        deliveryId: delivery.id,
        status: input.status,
        ...(input.notes !== undefined && {
          notes: input.notes,
        }),
        ...(input.location !== undefined && {
          location: input.location,
        }),
      },
    });

    if (input.status === "SUCCESSFUL") {
      const completedDelivery = await completeDelivery(
        tx,
        delivery.id,
        new Date(),
      );

      return {
        attempt,
        delivery: completedDelivery,
      };
    }

    return {
      attempt,
      delivery: await tx.delivery.findUnique({
        where: { id: delivery.id },
      }),
    };
  });
}


export async function getDeliveryAgentProfile(staffAccountId: string) {
  const staff = await prisma.staffAccount.findFirst({
    where: {
      id: staffAccountId,
      status: "ACTIVE",
      roles: { some: { role: { name: "DELIVERY_AGENT" } } },
    },
    select: { id: true },
  });
  if (!staff) throw new AppError("Delivery agent account not found", 404);

  const agentCode = `CCB-AG-${staff.id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
  const profile = await prisma.deliveryAgentProfile.upsert({
    where: { staffAccountId },
    create: { staffAccountId, agentCode },
    update: {},
    include: {
      staffAccount: { select: { id: true, firstName: true, lastName: true, email: true, status: true } },
      hubAssignments: {
        where: { unassignedAt: null },
        include: { hub: true },
        take: 1,
      },
      vehicles: { orderBy: { createdAt: "desc" } },
      shifts: { orderBy: { startsAt: "desc" }, take: 10 },
    },
  });
  return profile;
}

export async function updateDeliveryAgentProfile(
  staffAccountId: string,
  input: {
    phone?: string | null;
    photoUrl?: string | null;
    emergencyContactName?: string | null;
    emergencyContactPhone?: string | null;
    emergencyContactRelationship?: string | null;
  },
) {
  await getDeliveryAgentProfile(staffAccountId);
  return prisma.deliveryAgentProfile.update({
    where: { staffAccountId },
    data: input,
    include: {
      staffAccount: { select: { id: true, firstName: true, lastName: true, email: true, status: true } },
      hubAssignments: { where: { unassignedAt: null }, include: { hub: true }, take: 1 },
      vehicles: { orderBy: { createdAt: "desc" } },
      shifts: { orderBy: { startsAt: "desc" }, take: 10 },
    },
  });
}
